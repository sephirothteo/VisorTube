BLOOD ?= blood
PYTHON ?= python3
PREFIX ?= $(HOME)/.local
TARGET := build/visortube

.PHONY: all check test test-ui install uninstall clean site test-site test-browser
all: $(TARGET)

build/cover.c: data/cover.jpg tools/cover.py
	"$(PYTHON)" tools/cover.py

$(TARGET): build/cover.c package.blood package.lock $(wildcard src/*.blood)
	mkdir -p build
	BLOOD_CPU=generic "$(BLOOD)" build --release --frozen -o "$@"

check: build/cover.c
	"$(BLOOD)" check --frozen
	"$(BLOOD)" lint
	desktop-file-validate data/visortube.desktop

test: build/cover.c
	BLOOD="$(BLOOD)" "$(PYTHON)" tools/test_vm.py
	"$(BLOOD)" test --engine native

test-ui: $(TARGET)
	bash tests/desktop.sh "$(TARGET)"
	timeout 90s dbus-run-session -- xvfb-run -a -s '-screen 0 1280x800x24 -extension GLX -nolisten tcp' env BLOOD="$(BLOOD)" "$(PYTHON)" tests/account_flow.py

install: $(TARGET)
	install -Dm755 "$(TARGET)" "$(DESTDIR)$(PREFIX)/bin/visortube"
	install -Dm644 data/visortube.svg "$(DESTDIR)$(PREFIX)/share/icons/hicolor/scalable/apps/visortube.svg"
	install -Dm644 data/visortube.desktop "$(DESTDIR)$(PREFIX)/share/applications/visortube.desktop"

uninstall:
	rm -f "$(DESTDIR)$(PREFIX)/bin/visortube" \
		"$(DESTDIR)$(PREFIX)/share/applications/visortube.desktop" \
		"$(DESTDIR)$(PREFIX)/share/icons/hicolor/scalable/apps/visortube.svg"

clean:
	rm -f "$(TARGET)" build/cover.c

site:
	BLOOD="$(BLOOD)" node tools/site.mjs

test-site: site
	node tests/site.mjs
	node tests/feed.mjs

test-browser: test-site
	node tests/browser.mjs
