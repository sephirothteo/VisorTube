BLOOD ?= blood
PREFIX ?= $(HOME)/.local
TARGET := build/visortube

.PHONY: all check test test-ui install uninstall clean
all: $(TARGET)

$(TARGET): package.blood package.lock $(wildcard src/*.blood)
	mkdir -p build
	BLOOD_CPU=generic "$(BLOOD)" build --release --frozen -o "$@"

check:
	"$(BLOOD)" check --frozen
	"$(BLOOD)" lint
	desktop-file-validate data/visortube.desktop

test:
	"$(BLOOD)" test --engine vm
	"$(BLOOD)" test --engine native

test-ui: $(TARGET)
	bash tests/desktop.sh "$(TARGET)"

install: $(TARGET)
	install -Dm755 "$(TARGET)" "$(DESTDIR)$(PREFIX)/bin/visortube"
	install -Dm644 data/visortube.svg "$(DESTDIR)$(PREFIX)/share/icons/hicolor/scalable/apps/visortube.svg"
	install -Dm644 data/visortube.desktop "$(DESTDIR)$(PREFIX)/share/applications/visortube.desktop"

uninstall:
	rm -f "$(DESTDIR)$(PREFIX)/bin/visortube" \
		"$(DESTDIR)$(PREFIX)/share/applications/visortube.desktop" \
		"$(DESTDIR)$(PREFIX)/share/icons/hicolor/scalable/apps/visortube.svg"

clean:
	rm -f "$(TARGET)"
