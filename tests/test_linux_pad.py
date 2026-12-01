import unittest
from py_modules.linux_pad import axis_value,trigger_value,Pad,BUTTONS,EV_ABS,EV_KEY,EV_SYN,SYN_REPORT,SYN_DROPPED,device_buttons,intentional

class LinuxPadTest(unittest.TestCase):
    def pad(self):
        p=Pad.__new__(Pad)
        p.fd=-1;p.keys=set(BUTTONS);p.axes={0,1,3,4,16,17};p.button_map=BUTTONS
        p.ranges={a:(-32768,32767) for a in (0,1,3,4)}
        p.raw={a:0 for a in (0,1,3,4,16,17)}
        p.pressed=set();p.trigger=[False,False];p.dropped=False;p.dirty=False;p.serial=0;p.monotonic_events=True;p.event_count=0;p.latest=p.frame(0)
        return p
    def test_axes(self):
        self.assertEqual(axis_value(-32768,-32768,32767),-1)
        self.assertEqual(axis_value(32767,-32768,32767),1)
        self.assertAlmostEqual(axis_value(0,-32768,32767),0,places=4)
    def test_trigger_hysteresis(self):
        self.assertFalse(trigger_value(150,0,255,False))
        self.assertTrue(trigger_value(150,0,255,True))
    def test_ordered_edges_and_timestamp(self):
        p=self.pad()
        p.feed(1,100,EV_ABS,0,32767)
        p.feed(1,200,EV_KEY,BUTTONS[6],1)
        a=p.feed(1,300,EV_SYN,SYN_REPORT,0)
        p.feed(1,400,EV_KEY,BUTTONS[6],0)
        b=p.feed(1,500,EV_SYN,SYN_REPORT,0)
        self.assertEqual(a["axes"][0],1)
        self.assertTrue(a["buttons"][6]);self.assertFalse(b["buttons"][6])
        self.assertLess(a["time"],b["time"])
    def test_dpad(self):
        p=self.pad()
        p.feed(1,0,EV_ABS,16,-1)
        p.feed(1,0,EV_ABS,17,1)
        f=p.feed(1,0,EV_SYN,SYN_REPORT,0)
        self.assertTrue(f["buttons"][14]);self.assertTrue(f["buttons"][13])
    def test_drop_not_replayed(self):
        p=self.pad()
        p.sync=lambda:None
        p.feed(1,0,EV_SYN,SYN_DROPPED,0)
        self.assertIsNone(p.feed(1,0,EV_KEY,BUTTONS[6],1))
        self.assertEqual(p.feed(1,0,EV_SYN,SYN_REPORT,0),"resync")
        self.assertNotIn(BUTTONS[6],p.pressed)

    def test_xbox_xy_aliases(self):
        self.assertEqual(device_buttons(0x045e,0x028e)[2:4],(0x133,0x134))
        self.assertEqual(device_buttons(0x28de,0x11ff)[2:4],(0x133,0x134))
        self.assertEqual(device_buttons(0x054c,0x0ce6)[2:4],(0x134,0x133))
        self.assertEqual(device_buttons(0x045e,0x0b00,True)[2:4],(0x134,0x133))
    def test_intentional_selection(self):
        self.assertFalse(intentional({"axes":[.1,.1,.2,.2],"buttons":[False]*17}))
        self.assertTrue(intentional({"axes":[.5,.5,0,0],"buttons":[False]*17}))
        self.assertTrue(intentional({"axes":[0]*4,"buttons":[True]+[False]*16}))

    def test_deck_report(self):
        import struct
        from py_modules.linux_pad import deck_report
        data=bytearray(64);data[:4]=bytes([1,0,9,64])
        struct.pack_into('<I',data,8,0x80|0x2|0x4000000)
        struct.pack_into('<hhhh',data,48,32767,-32767,-32767,32767)
        f=deck_report(data)
        self.assertEqual(f['axes'],[1,1,-1,-1])
        self.assertEqual([i for i,b in enumerate(f['buttons']) if b],[0,6,11])
        self.assertIsNone(deck_report(bytes(64)))
        self.assertIsNone(deck_report(data[:63]))
    def test_grabbed_ally_snapshot(self):
        from unittest.mock import patch
        p=self.pad();p.snapshot_allowed=True;p.snapshot_mode=False;p.last_event=0;p.last_snapshot=0
        with patch('py_modules.linux_pad.bits',return_value={BUTTONS[6]}),patch('py_modules.linux_pad.absinfo',side_effect=lambda fd,a:(32767 if a==0 else 0,-32768,32767,0,0,0)):
            frame,changed=p.snapshot()
            self.assertTrue(changed);self.assertTrue(frame['buttons'][6]);self.assertEqual(frame['axes'][0],1)
            self.assertTrue(p.snapshot_mode)

    def test_ally_physical_report(self):
        import struct
        from py_modules.linux_pad import ally_report
        report=bytes([11])+struct.pack('<6H',65535,0,32768,32768,1023,0)+bytes([0x15,0x03,8])
        f=ally_report(report)
        self.assertEqual(f['axes'],[1,-1,0,0])
        self.assertEqual([i for i,b in enumerate(f['buttons']) if b],[0,2,4,6,10,11,12,14])
        self.assertIsNone(ally_report(report[:15]))
        self.assertIsNone(ally_report(bytes(16)))
        self.assertEqual(ally_report(report+b'\0'),f)
        self.assertEqual(device_buttons(0x0b05,0x1b4c)[2:4],(0x133,0x134))
