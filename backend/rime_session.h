#ifndef DECKFLOAT_RIME_SESSION_H
#define DECKFLOAT_RIME_SESSION_H

#include <stdio.h>
#include <stdlib.h>
#include <dlfcn.h>
#include <rime_api.h>

static RimeSessionId open_t9(RimeApi *api, const char *shared, const char *user) {
    RIME_STRUCT(RimeTraits, traits);
    traits.shared_data_dir = shared;
    traits.user_data_dir = user;
    traits.app_name = "rime.deckfloat_m0";
    traits.log_dir = user;
    traits.min_log_level = getenv("DECKFLOAT_RIME_QUIET") ? 3 : 2;
    api->setup(&traits);
    const char *lua = getenv("DECKFLOAT_RIME_LUA_LIBRARY");
    const char *modules[] = {"deployer", "default", "lua", NULL};
    if (lua && *lua) {
        if (!dlopen(lua, RTLD_NOW | RTLD_GLOBAL) || !api->find_module("lua")) return 0;
        traits.modules = modules;
    }
    api->deployer_initialize(&traits);
    api->initialize(&traits);

    char schema[4096];
    int size = snprintf(schema, sizeof(schema), "%s/t9.schema.yaml", shared);
    if (size < 1 || (size_t)size >= sizeof(schema) || !api->deploy_schema(schema)) return 0;
    RimeSessionId session = api->create_session();
    if (session && api->select_schema(session, "t9")) return session;
    if (session) api->destroy_session(session);
    return 0;
}

#endif
