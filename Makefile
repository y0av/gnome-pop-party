UUID     = pop-party@y0av.github.io
EXT_HOME = $(HOME)/.local/share/gnome-shell/extensions
EXTDIR   = $(EXT_HOME)/$(UUID)
FILES    = extension.js prefs.js particleEngine.js effects.js metadata.json
SCHEMA   = schemas/org.gnome.shell.extensions.pop-party.gschema.xml
JS       = extension.js prefs.js particleEngine.js effects.js

.PHONY: all schemas install link uninstall enable disable prefs info pack lint

all: install

schemas:
	glib-compile-schemas schemas

install: schemas
	mkdir -p $(EXTDIR)/schemas
	cp -f $(FILES) $(EXTDIR)/
	cp -f $(SCHEMA) $(EXTDIR)/schemas/
	glib-compile-schemas $(EXTDIR)/schemas
	@echo
	@echo "Installed to $(EXTDIR)"
	@echo "Wayland: log out/in, then:  gnome-extensions enable $(UUID)"

# Symlink the working tree as the installed extension (live edits, no copy).
link: schemas
	mkdir -p $(EXT_HOME)
	ln -sfn $(CURDIR) $(EXTDIR)
	@echo "Symlinked $(CURDIR) -> $(EXTDIR)"

uninstall:
	rm -rf $(EXTDIR)

enable:
	gnome-extensions enable $(UUID)

disable:
	gnome-extensions disable $(UUID)

prefs:
	gnome-extensions prefs $(UUID)

info:
	gnome-extensions info $(UUID)

pack: schemas
	gnome-extensions pack --force \
	  --extra-source=particleEngine.js \
	  --extra-source=effects.js \
	  --out-dir=. .

# Pure-syntax check: copy each ESM file to a .mjs temp so node parses it as a
# module (import specifiers are not resolved during --check).
lint:
	@tmp=$$(mktemp -d); ok=1; \
	for f in $(JS); do \
	  cp "$$f" "$$tmp/$$f.mjs"; \
	  if node --check "$$tmp/$$f.mjs"; then echo "ok:   $$f"; else echo "FAIL: $$f"; ok=0; fi; \
	done; \
	rm -rf "$$tmp"; \
	test $$ok -eq 1
