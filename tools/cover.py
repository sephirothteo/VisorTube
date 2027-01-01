"""Embed the shared poster into the standalone GTK executable."""
from pathlib import Path

image = Path("data/cover.jpg").read_bytes()
path = Path("build/cover.c")
path.parent.mkdir(exist_ok=True)
with path.open("w", encoding="ascii") as out:
    print("#include <stddef.h>", file=out)
    print("static const unsigned char jpeg[] = {", file=out)
    for i in range(0, len(image), 32):
        print(",".join(map(str, image[i:i + 32])) + ",", file=out)
    print("};", file=out)
    print("const unsigned char *vt_poster(void) { return jpeg; }", file=out)
    print("size_t vt_poster_length(void) { return sizeof(jpeg); }", file=out)
