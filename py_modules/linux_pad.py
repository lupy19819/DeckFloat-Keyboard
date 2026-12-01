"""Read-only Linux gamepad adapter. No grabs, writes, keyboard monitoring or system changes."""
import asyncio
import errno
import fcntl
import glob
import os
import struct
import time

EV_SYN, EV_KEY, EV_ABS = 0, 1, 3
SYN_REPORT, SYN_DROPPED = 0, 3
# Linux positional buttons, in the existing standard gamepad order.
BUTTONS = (0x130,0x131,0x134,0x133,0x136,0x137,0x138,0x139,
           0x13a,0x13b,0x13d,0x13e,0x220,0x221,0x222,0x223,0x13c)
AXES = (0,1,3,4)
HAT_X,HAT_Y=16,17
EVENT=struct.Struct("@llHHi")
ABSINFO=struct.Struct("=iiiiii")
INPUTID=struct.Struct("=HHHH")
MAX_FRAMES=128

def ioctl_read(n,size):
    return (2<<30)|(size<<16)|(ord("E")<<8)|n

def bits(fd,n,size):
    buf=bytearray(size)
    fcntl.ioctl(fd,ioctl_read(n,size),buf,True)
    return {i for i in range(size*8) if buf[i//8] & (1<<(i%8))}

def absinfo(fd,axis):
    buf=bytearray(ABSINFO.size)
    fcntl.ioctl(fd,ioctl_read(0x40+axis,len(buf)),buf,True)
    return ABSINFO.unpack(buf)

def device_buttons(vendor,product,virtual=False):
    # xpad reports X as BTN_X/BTN_NORTH and Y as BTN_Y/BTN_WEST.
    # Steam's X360 virtual output and Microsoft's Xbox-compatible devices use this layout.
    if (vendor==0x045e and not virtual) or (vendor,product) in {(0x28de,0x11ff),(0x0b05,0x1b4c)}:
        return BUTTONS[:2]+(0x133,0x134)+BUTTONS[4:]
    return BUTTONS

def intentional(frame):
    a=frame["axes"]
    return any(frame["buttons"][:16]) or a[0]*a[0]+a[1]*a[1]>=.62**2 or a[2]*a[2]+a[3]*a[3]>=.62**2

def axis_value(value,lo,hi):
    if hi<=lo:return 0.0
    return max(-1.0,min(1.0,2*(value-lo)/(hi-lo)-1))

def trigger_value(value,lo,hi,held):
    if hi<=lo:return False
    return (value-lo)/(hi-lo)>=(.45 if held else .65)

class Pad:
    def __init__(self,fd,path,keys,axes,button_map=BUTTONS):
        self.fd,self.path,self.keys,self.axes=fd,path,keys,axes
        self.button_map=button_map
        self.ranges={}
        self.raw={}
        self.pressed=set()
        self.trigger=[False,False]
        self.dropped=False
        self.dirty=False
        self.stamp=0
        self.snapshot_allowed=False
        self.monotonic_events=False
        self.snapshot_mode=False
        self.last_event=time.monotonic()
        self.last_snapshot=0
        self.event_count=0
        self.serial=0
        self.latest=None
        self.sync()

    def sync(self):
        self.pressed=bits(self.fd,0x18,96)
        relevant=set(AXES)|{HAT_X,HAT_Y,2,5,9,10}
        for axis in self.axes & relevant:
            val,lo,hi,*_=absinfo(self.fd,axis)
            self.ranges[axis]=(lo,hi)
            self.raw[axis]=val
        self.trigger=[False,False]
        self.latest=self.frame(time.monotonic()*1000)

    def snapshot(self):
        # EVIOCGRAB blocks delivery to this fd, not updates to input_dev state.
        # Use only for identified ASUS/Xbox-compatible complete gamepads.
        now=time.monotonic()
        if not self.snapshot_allowed or now-self.last_event<.15 or now-self.last_snapshot<.025:return None
        if self.event_count and not self.snapshot_mode:return None
        self.last_snapshot=now
        old=self.latest
        self.pressed=bits(self.fd,0x18,96)
        for a in self.raw:
            val,*_=absinfo(self.fd,a)
            self.raw[a]=val
        current=self.frame(now*1000)
        if old is None or (old['axes'],old['buttons'])!=(current['axes'],current['buttons']):
            changed_source=not self.snapshot_mode
            self.snapshot_mode=True
            self.latest=current
            return current,changed_source
        return None

    def frame(self,stamp):
        axes=[axis_value(self.raw[a],*self.ranges[a]) for a in AXES]
        buttons=[b in self.pressed for b in self.button_map]
        for i,choices in enumerate(((2,10),(5,9))):
            # Prefer the physical digital trigger when advertised, otherwise use its analog axis.
            if BUTTONS[6+i] not in self.keys:
                for a in choices:
                    if a in self.raw:
                        self.trigger[i]=trigger_value(self.raw[a],*self.ranges[a],self.trigger[i])
                        buttons[6+i]=self.trigger[i]
                        break
        if HAT_X in self.raw:
            buttons[14]|=self.raw[HAT_X]<0
            buttons[15]|=self.raw[HAT_X]>0
        if HAT_Y in self.raw:
            buttons[12]|=self.raw[HAT_Y]<0
            buttons[13]|=self.raw[HAT_Y]>0
        self.serial+=1
        return {"axes":axes,"buttons":buttons,"time":stamp,"seq":self.serial}

    def feed(self,sec,usec,typ,code,value):
        if typ in (EV_KEY,EV_ABS):
            self.last_event=time.monotonic()
            self.event_count+=1
        if typ==EV_SYN and code==SYN_DROPPED:
            self.dropped=True
            self.dirty=False
            return None
        if self.dropped:
            if typ==EV_SYN and code==SYN_REPORT:
                self.sync()
                self.dropped=False
                return "resync"
            return None
        if typ==EV_KEY and code in BUTTONS and value in (0,1):
            old=code in self.pressed
            if value:self.pressed.add(code)
            else:self.pressed.discard(code)
            self.dirty|=old!=bool(value)
        elif typ==EV_ABS and code in self.raw:
            self.dirty|=self.raw[code]!=value
            self.raw[code]=value
        elif typ==EV_SYN and code==SYN_REPORT and self.dirty:
            self.dirty=False
            next_frame=self.frame(sec*1000+usec/1000 if self.monotonic_events else time.monotonic()*1000)
            old=self.latest
            self.latest=next_frame
            if old is None or (old["axes"],old["buttons"])!=(next_frame["axes"],next_frame["buttons"]):
                return next_frame
        return None

    def close(self):
        if self.fd>=0:
            os.close(self.fd)
            self.fd=-1

def open_pad(path):
    fd=os.open(path,os.O_RDONLY|os.O_NONBLOCK|os.O_CLOEXEC)
    try:
        keys=bits(fd,0x21,96)
        axes=bits(fd,0x23,8)
        # Complete dual-stick pad only; never consume keyboard/mouse or partial sensors.
        if not set(AXES)<=axes or not {0x130,0x131,0x133,0x134,0x136,0x137}<=keys:
            return None
        if not all(BUTTONS[6+i] in keys or bool(set(a)&axes) for i,a in enumerate(((2,10),(5,9)))):
            return None
        ident=bytearray(INPUTID.size)
        fcntl.ioctl(fd,ioctl_read(0x02,len(ident)),ident,True)
        _,vendor,product,_=INPUTID.unpack(ident)
        sys_path=os.path.realpath('/sys/class/input/'+os.path.basename(path)+'/device')
        virtual='/devices/virtual/input/' in sys_path
        pad=Pad(fd,path,keys,axes,device_buttons(vendor,product,virtual))
        pad.snapshot_allowed=(vendor,product) in {(0x0b05,0x1abe),(0x0b05,0x1b4c),(0x045e,0x028e),(0x045e,0x0b00),(0x045e,0x0b12),(0x28de,0x11ff)}
        try:
            fcntl.ioctl(fd,(1<<30)|(4<<16)|(ord('E')<<8)|0xa0,struct.pack('i',time.CLOCK_MONOTONIC))
            pad.monotonic_events=True
        except OSError:pass
        if any(pad.ranges[a][0]>=pad.ranges[a][1] for a in AXES):
            return None
        fd=-1
        return pad
    finally:
        if fd>=0:os.close(fd)

DECK_PIDS={0x1205,0x12f0,0x12fa,0x12fb,0x12fc,0x12fd,0x12fe,0x12ff}
DECK_MASKS=(0x80,0x20,0x40,0x10,8,4,2,1,0x1000,0x4000,0x400000,0x4000000,0x100,0x800,0x400,0x200,0x2000)

def deck_report(data):
    # Linux hid-steam / SDL / InputPlumber PackedInputDataReport.
    if len(data)!=64 or data[:3]!=b'\x01\x00\x09':return None
    mask=struct.unpack_from('<I',data,8)[0]
    sticks=struct.unpack_from('<hhhh',data,48)
    axes=[max(-1.,min(1.,v/32767))*(-1 if i%2 else 1) for i,v in enumerate(sticks)]
    return {"axes":axes,"buttons":[bool(mask&b) for b in DECK_MASKS]}

def ally_report(data,held=(False,False)):
    # hid-asus Ally X raw_event: report 0x0b, 6 LE16 axes and 3 button bytes.
    # Accept the documented 16-byte payload+ID or an extra padding byte only.
    if len(data) not in (16,17) or data[0]!=0x0b:return None
    x,y,rx,ry,lt,rt=struct.unpack_from('<6H',data,1)
    if lt>1023 or rt>1023:return None
    axes=[max(-1.,min(1.,(v-32768)/32767)) for v in (x,y,rx,ry)]
    first,second,hat=data[13:16]
    buttons=[bool(first&(1<<i)) for i in range(6)]
    buttons.extend((trigger_value(lt,0,1023,held[0]),trigger_value(rt,0,1023,held[1])))
    buttons.extend((bool(first&64),bool(first&128),bool(second&1),bool(second&2)))
    buttons.extend((hat in (1,2,8),hat in (4,5,6),hat in (6,7,8),hat in (2,3,4),bool(second&4)))
    return {"axes":axes,"buttons":buttons}

class DeckHid:
    def __init__(self,fd,path,kind='deck'):
        self.fd,self.path=fd,path
        self.kind=kind
        self.latest=None
        self.serial=0
        self.event_count=0
        self.last_report=time.monotonic()
    def read(self):
        result=[]
        reset=False
        for _ in range(256):
            try:data=os.read(self.fd,256)
            except BlockingIOError:break
            if not data:raise OSError(errno.ENODEV,'removed')
            f=ally_report(data,self.latest['buttons'][6:8] if self.latest else (False,False)) if self.kind=='ally' else deck_report(data)
            if f is None:continue
            self.event_count+=1
            self.last_report=time.monotonic()
            if self.latest is not None and (f['axes'],f['buttons'])==(self.latest['axes'],self.latest['buttons']):continue
            self.serial+=1
            f.update(time=time.monotonic()*1000,seq=self.serial)
            self.latest=f
            result.append(f)
            if len(result)>MAX_FRAMES:
                reset=True;result=[]
        else:reset=True
        if self.latest is not None and time.monotonic()-self.last_report>1.0:raise OSError(errno.ENODEV,'silent HID')
        return result,reset
    def close(self):
        if self.fd>=0:os.close(self.fd);self.fd=-1

def open_deck_hid(path):
    node=os.path.basename(path)
    directory='/sys/class/hidraw/'+node+'/device/'
    with open(directory+'uevent') as f:
        ident=next((line.strip().split('=')[1] for line in f if line.startswith('HID_ID=')),None)
    if not ident:return None
    _,vid,pid=(int(x,16) for x in ident.split(':'))
    if vid==0x28de and pid in DECK_PIDS:
        with open(directory+'report_descriptor','rb') as f:desc=f.read(4096)
        if not desc.startswith(b'\x06\xff\xff\x09\x01\xa1\x01'):return None
        kind='deck'
    elif (vid,pid)==(0x0b05,0x1b4c):
        # Only the actual USB gamepad interface, never the vendor/config keyboard.
        usb_interface=os.path.dirname(os.path.realpath(directory))
        with open(os.path.join(usb_interface,'bInterfaceNumber')) as f:
            if int(f.read().strip(),16)!=5:return None
        with open(directory+'report_descriptor','rb') as f:desc=f.read(4096)
        if b'\x85\x0b' not in desc:return None
        kind='ally'
    else:return None
    fd=os.open(path,os.O_RDONLY|os.O_NONBLOCK|os.O_CLOEXEC)
    return DeckHid(fd,path,kind)

class LinuxPad:
    """One lease, one selected complete source. Read batches, not last-state polling."""
    def __init__(self):
        self.token=None
        self.pads={}
        self.selected=None
        self.scan_at=0
        self.expiry=None
        self.denied=0

    def close(self,token=None):
        if token is not None and self.token!=token:return
        if self.expiry is not None:self.expiry.cancel()
        self.expiry=None
        for pad in self.pads.values():pad.close()
        self.pads.clear()
        self.token=self.selected=None

    def renew(self):
        if self.expiry is not None:self.expiry.cancel()
        self.expiry=asyncio.get_running_loop().call_later(2.5,self.close,self.token)

    def start(self,token):
        if not isinstance(token,str) or not 16<=len(token)<=64 or not token.isalnum():
            return {"status":"invalid"}
        if self.token!=token:
            self.close()
            self.token=token
            self.scan_at=0
        self.renew()
        return self.poll(token)

    def scan(self):
        self.denied=0
        for path in sorted(glob.glob('/dev/hidraw*')+glob.glob('/dev/input/event*')):
            if path in self.pads:continue
            try:
                pad=open_deck_hid(path) if '/hidraw' in path else open_pad(path)
                if pad:self.pads[path]=pad
            except PermissionError:self.denied+=1
            except (OSError,ValueError):pass

    def poll(self,token):
        if not self.token or token!=self.token:return {"status":"stale","frames":[]}
        self.renew()
        if time.monotonic()>=self.scan_at:
            self.scan_at=time.monotonic()+1
            self.scan()
        frames=[]
        reset=False
        for path,pad in list(self.pads.items()):
            # Bound work and do not accumulate events for other devices.
            try:
                if isinstance(pad,DeckHid):
                    incoming,overflow=pad.read()
                    if self.selected is None and not reset and any(intentional(f) for f in incoming):
                        self.selected=path;reset=True
                    if self.selected==path:
                        frames.extend(incoming);reset|=overflow
                    continue
                for _ in range(8):
                    try:data=os.read(pad.fd,EVENT.size*64)
                    except BlockingIOError:break
                    if not data:raise OSError(errno.ENODEV,"removed")
                    if len(data)%EVENT.size:raise OSError(errno.EIO,"partial report")
                    for ev in EVENT.iter_unpack(data):
                        if pad.snapshot_mode:
                            # A real stream resumed; resynchronize rather than replay stale edges.
                            pad.snapshot_mode=False
                            pad.sync()
                            if self.selected==path:reset=True
                        frame=pad.feed(*ev)
                        if frame=="resync":
                            if self.selected==path:reset=True
                        elif frame is not None:
                            if self.selected is None and not reset and intentional(frame):
                                # First meaningful input picks the active pad; it is never submitted.
                                self.selected=path
                                reset=True
                            if self.selected==path:frames.append(frame)
                    if len(frames)>MAX_FRAMES:
                        reset=True
                        frames=[]
                else:
                    if self.selected==path:reset=True
                snapshot=pad.snapshot() if self.selected in (None,path) else None
                if snapshot is not None:
                    f,changed_source=snapshot
                    if self.selected is None and not reset and intentional(f):self.selected=path;reset=True
                    if self.selected==path:
                        frames.append(f);reset|=changed_source
            except OSError:
                pad.close()
                del self.pads[path]
                if self.selected==path:
                    self.selected=None
                    reset=True
        if self.selected is None:
            return {"status":"waiting" if self.pads else "permission" if self.denied else "missing","frames":[],"counts":self.counts()}
        pad=self.pads[self.selected]
        if reset or len(frames)>MAX_FRAMES:frames=[pad.latest];reset=True
        if not frames:frames=[pad.latest]
        kind="hid-ally" if isinstance(pad,DeckHid) and pad.kind=='ally' else "hid" if isinstance(pad,DeckHid) else "snapshot" if pad.snapshot_mode else "evdev"
        return {"status":"ready","reset":reset,"frames":[dict(f,id=kind+":"+self.selected) for f in frames],"counts":self.counts()}

    def counts(self):
        return [sum(not isinstance(p,DeckHid) for p in self.pads.values()),sum(isinstance(p,DeckHid) for p in self.pads.values()),sum(p.event_count for p in self.pads.values()),self.denied]
