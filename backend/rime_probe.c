#include <stdio.h>
#include <string.h>
#include "rime_session.h"

typedef struct {
    const char *keys;
    const char *expected;
} Example;

static int check_example(RimeApi *api, RimeSessionId session, Example example) {
    api->clear_composition(session);
    int consumed = 0;
    for (const char *key = example.keys; *key; ++key)
        consumed += api->process_key(session, (unsigned char)*key, 0) ? 1 : 0;

    RIME_STRUCT(RimeContext, context);
    int menu = api->get_context(session, &context);
    printf("%s consumed=%d/%zu page=%d preedit_bytes=%d", example.keys, consumed,
        strlen(example.keys), menu ? context.menu.page_no : -1,
        menu ? context.composition.length : -1);
    if (menu) api->free_context(&context);

    int index = -1;
    RimeCandidateListIterator iter = {0};
    if (api->candidate_list_begin(session, &iter)) {
        while (api->candidate_list_next(&iter) && iter.index < 250) {
            if (strcmp(iter.candidate.text, example.expected) == 0) {
                index = iter.index;
                break;
            }
        }
        api->candidate_list_end(&iter);
    }

    RIME_STRUCT(RimeCommit, result);
    int selected = index >= 0 && api->select_candidate(session, (size_t)index);
    int committed = selected && api->get_commit(session, &result);
    int matches = committed && strcmp(result.text, example.expected) == 0;
    printf(" candidate_index=%d commit_match=%s\n", index, matches ? "yes" : "no");
    if (committed) api->free_commit(&result);
    return matches && consumed == (int)strlen(example.keys);
}

int main(int argc, char **argv) {
    if (argc != 3) {
        fprintf(stderr, "usage: rime-probe SHARED_DATA USER_DATA\n");
        return 2;
    }

    RimeApi *api = rime_get_api();
    RimeSessionId session = open_t9(api, argv[1], argv[2]);
    printf("librime=%s lua_module=%s open_t9=%d\n",
        api->get_version(), api->find_module("lua") ? "yes" : "no", session != 0);

    const Example examples[] = {{"98384", "组队"}, {"64426", "你好"}, {"54649464", "精英"}, {"38236", "副本"}};
    size_t passed = 0;
    if (session) {
        for (size_t i = 0; i < sizeof(examples) / sizeof(*examples); ++i)
            passed += check_example(api, session, examples[i]);
    }
    if (session) api->destroy_session(session);
    api->finalize();
    return passed == sizeof(examples) / sizeof(*examples) ? 0 : 1;
}
