/* Prototype-only Rime session. One command and one JSON response per line. */
#include <string.h>
#include <stdlib.h>
#include "rime_session.h"

static void json_string(const char *text) {
    putchar('"');
    for (const unsigned char *p = (const unsigned char *)(text ? text : ""); *p; ++p) {
        if (*p == '"' || *p == '\\') printf("\\%c", *p);
        else if (*p < 32) printf("\\u%04x", (unsigned)*p);
        else putchar(*p);
    }
    putchar('"');
}

static void send_context(RimeApi *api, RimeSessionId session, int accepted) {
    RIME_STRUCT(RimeCommit, commit);
    RIME_STRUCT(RimeContext, context);
    int has_commit = api->get_commit(session, &commit);
    int has_context = api->get_context(session, &context);
    printf("{\"ok\":%s,\"commit\":", accepted ? "true" : "false");
    json_string(has_commit ? commit.text : "");
    printf(",\"preedit\":");
    json_string(has_context ? context.composition.preedit : "");
    printf(",\"page\":%d,\"lastPage\":%s,\"candidates\":[",
           has_context ? context.menu.page_no : 0,
           !has_context || !context.menu.num_candidates || context.menu.is_last_page ? "true" : "false");
    for (int i = 0; has_context && i < context.menu.num_candidates; ++i) {
        if (i) putchar(',');
        json_string(context.menu.candidates[i].text);
    }
    puts("]}");
    fflush(stdout);
    if (has_commit) api->free_commit(&commit);
    if (has_context) api->free_context(&context);
}

static int act(RimeApi *api, RimeSessionId session, const char *command) {
    if (!strcmp(command, "state")) return 1;
    if (!strcmp(command, "clear")) {
        api->clear_composition(session);
        return 1;
    }
    if (strlen(command) == 1 && command[0] >= '1' && command[0] <= '9')
        return api->process_key(session, command[0], 0);
    if (!strcmp(command, "back")) return api->process_key(session, 0xff08, 0);
    if (!strcmp(command, "space")) return api->process_key(session, ' ', 0);
    if (!strcmp(command, "prev")) return api->process_key(session, 0xff55, 0);
    if (!strcmp(command, "next")) return api->process_key(session, 0xff56, 0);
    if (!strncmp(command, "select ", 7)) {
        char *end;
        long index = strtol(command + 7, &end, 10);
        if (end != command + 7 && !*end && index >= 0 && index < 32)
            return api->select_candidate_on_current_page(session, (size_t)index);
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc != 3) return 2;
    RimeApi *api = rime_get_api();
    RimeSessionId session = open_t9(api, argv[1], argv[2]);
    if (session) {
        char *line = NULL;
        size_t capacity = 0;
        while (getline(&line, &capacity, stdin) >= 0) {
            line[strcspn(line, "\r\n")] = '\0';
            send_context(api, session, act(api, session, line));
        }
        free(line);
        api->destroy_session(session);
    }
    api->finalize();
    return session ? 0 : 1;
}
