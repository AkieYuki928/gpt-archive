#!/bin/sh
set -eu
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
make_lib(){
 name=$1
 shift
 printf 'LIBRARY %s.dll\nEXPORTS\n' "$name" > "$tmp/$name.def"
 printf '%s\n' "$@" >> "$tmp/$name.def"
 printf '.text\n' > "$tmp/stubs.s"
 for sym in "$@"; do printf '.global %s\n%s: ret\n' "$sym" "$sym" >> "$tmp/stubs.s"; done
 as "$tmp/stubs.s" -o "$tmp/stubs.o"
 objcopy -O pe-x86-64 "$tmp/stubs.o" "$tmp/stubs.obj"
 ld -mi386pep --dll --out-implib "$tmp/$name.a" "$tmp/$name.def" "$tmp/stubs.obj" -o "$tmp/stub.dll"
}
make_lib KERNEL32 GetEnvironmentVariableW GetModuleFileNameW GetFileAttributesW ExitProcess
make_lib USER32 MessageBoxW
make_lib SHELL32 ShellExecuteW
make_lib SHLWAPI UrlCreateFromPathW
gcc -c -O2 -mabi=ms -mno-red-zone -fshort-wchar -fno-stack-protector -fno-asynchronous-unwind-tables -fno-builtin -fno-merge-constants -fpie launcher.c -o "$tmp/main.o"
objcopy -O pe-x86-64 -R .comment --add-symbol .rodata=.rodata:0,global --add-symbol .bss=.bss:0,global "$tmp/main.o" "$tmp/main.obj"
python3 reloc.py "$tmp/main.o" "$tmp/main.obj"
ld -mi386pep --subsystem windows -e start -s "$tmp/main.obj" "$tmp/KERNEL32.a" "$tmp/USER32.a" "$tmp/SHELL32.a" "$tmp/SHLWAPI.a" -o GPTArchive.exe
