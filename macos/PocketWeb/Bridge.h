#ifndef POCKETWEB_BRIDGE_H
#define POCKETWEB_BRIDGE_H
#include <stdlib.h>
char *pocketweb_call(const char *root, const char *action, const char *input);
void pocketweb_free(char *text);
#endif
