CC ?= cc
CFLAGS ?= -O2 -std=gnu11 -Wall -Wextra -Werror

parity: parity.c gebeta_core.h
	$(CC) $(CFLAGS) -o parity parity.c

test: parity selftest search_test
	./parity ../../engine/parity/sample.jsonl
	./selftest
	./search_test fixtures/search.txt

search_test: search_test.c gebeta_search.h gebeta_core.h
	$(CC) $(CFLAGS) -o search_test search_test.c

selftest: selftest.c gebeta_core.h
	$(CC) $(CFLAGS) -o selftest selftest.c

clean:
	rm -f parity selftest search_test
.PHONY: test clean
