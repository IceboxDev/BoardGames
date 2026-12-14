# 7 Wonders C++ engine — plain Makefile (no CMake dependency).
# Targets: `make test` (build+run unit/parity tests), `make cli` (sw7 binary),
# `make bench` (optimized cli + run bench), `make clean`.

CXX      ?= g++
CXXSTD   ?= -std=c++20
OPT      ?= -O2
WARN     ?= -Wall -Wextra
INCLUDES  = -Iinclude -Itests
CXXFLAGS  = $(CXXSTD) $(OPT) $(WARN) $(INCLUDES) -ffp-contract=off

BUILD     = build
SRC       = $(wildcard src/*.cpp)
TEST_SRC  = $(wildcard tests/*.cpp)
CLI_SRC   = $(wildcard cli/*.cpp)

# Run identity baked into every binary: a hash of the sources it was built from,
# the git commit (or "none" outside a checkout) and whether the tree was dirty.
SRC_HASH := $(shell cat Makefile $(wildcard include/sw/*.hpp) $(SRC) $(wildcard cli/*.cpp cli/*.hpp) | sha256sum | cut -c1-16)
# A copy shipped without .git (the VM's snapshots) carries .gitstamp, "<sha> <clean|dirty>",
# written by the copy step; with neither, the stamp reads "none" / "unknown" (never "clean").
GIT_SHA  := $(shell if [ -f .gitstamp ]; then cut -d' ' -f1 .gitstamp; \
              else git rev-parse --short=12 HEAD 2>/dev/null || echo none; fi)
GIT_DIRTY := $(shell if [ -f .gitstamp ]; then cut -d' ' -f2 .gitstamp; \
               elif git rev-parse HEAD >/dev/null 2>&1; then \
                 test -n "$$(git status --porcelain -- . 2>/dev/null)" && echo dirty || echo clean; \
               else echo unknown; fi)
STAMP    = -DSW7_SRC_HASH=\"$(SRC_HASH)\" -DSW7_GIT_SHA=\"$(GIT_SHA)\" -DSW7_GIT_DIRTY=\"$(GIT_DIRTY)\"

TEST_BIN  = $(BUILD)/sw_tests
CLI_BIN   = $(BUILD)/sw7

.PHONY: all test cli agent bench clean
all: test cli

$(BUILD):
	mkdir -p $(BUILD)

test: $(TEST_BIN)
	./$(TEST_BIN)

$(TEST_BIN): $(SRC) $(TEST_SRC) | $(BUILD)
	$(CXX) $(CXXFLAGS) $(SRC) $(TEST_SRC) -o $@

cli: $(CLI_BIN)

$(CLI_BIN): $(SRC) $(CLI_SRC) | $(BUILD)
	$(CXX) $(CXXFLAGS) $(STAMP) $(SRC) $(CLI_SRC) -o $@ -pthread

# Optimized deploy binary (the v1 AI the server auto-loads at build/sw7).
agent: | $(BUILD)
	$(CXX) $(CXXSTD) -O3 -march=native -ffp-contract=off -DNDEBUG $(STAMP) $(INCLUDES) $(SRC) $(CLI_SRC) -o $(CLI_BIN) -pthread

# The production binary (Railway): portable x86-64 (the build host is not the runtime host)
# and libstdc++/libgcc linked in, so the deploy image needs no C++ runtime. Same results as
# `agent` (-ffp-contract=off; vectorisation never reorders a sum here).
STATIC ?= -static-libstdc++ -static-libgcc
deploy: | $(BUILD)
	$(CXX) $(CXXSTD) -O3 -march=x86-64-v2 -ffp-contract=off -DNDEBUG $(STAMP) $(INCLUDES) $(SRC) $(CLI_SRC) -o $(CLI_BIN) -pthread $(STATIC)

# Optimized build for throughput numbers.
bench: agent
	./$(CLI_BIN) bench

clean:
	rm -rf $(BUILD)
