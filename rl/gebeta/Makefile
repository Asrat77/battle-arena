CC ?= cc
CFLAGS ?= -O2 -std=gnu11 -Wall -Wextra -Werror

parity: parity.c gebeta_core.h
	$(CC) $(CFLAGS) -o parity parity.c

test: parity selftest
	./parity ../../engine/parity/sample.jsonl
	./selftest

selftest: selftest.c gebeta_core.h
	$(CC) $(CFLAGS) -o selftest selftest.c

clean:
	rm -f parity selftest
.PHONY: test clean
