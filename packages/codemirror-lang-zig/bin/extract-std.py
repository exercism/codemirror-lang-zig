# Usage: python3 bin/extract-std.py <dir> src/std.ts
# <dir> holds lib/std/*.zig files (and zig/BuiltinFn.zig) from a Zig release.
# Builds the std completion lists from Zig 0.17.0's standard library source.
import re, sys, json, os
src, out = sys.argv[1], sys.argv[2]

def decls(text, indent):
    """Public declarations at one indent level, skipping deprecated ones."""
    lines = text.split('\n')
    res = {}
    pad = ' ' * indent
    for i, line in enumerate(lines):
        if not line.startswith(pad + 'pub ') or line.startswith(pad + ' '):
            continue
        doc = []
        j = i - 1
        while j >= 0 and lines[j].strip().startswith('///'):
            doc.append(lines[j]); j -= 1
        deprecated = any('eprecated' in d for d in doc)
        m = re.match(r'\s*pub (?:inline )?fn (\w+)\s*\(', line)
        if m:
            name = m.group(1)
            sig = line[line.index('(', m.end() - 1):]
            k = i
            while '{' not in sig and k + 1 < len(lines) and k < i + 12:
                k += 1; sig += ' ' + lines[k].strip()
            sig = re.sub(r'\s+', ' ', sig.split(' {')[0]).replace('( ', '(').replace(', )', ')')
            if len(sig) > 90: sig = sig[:87] + '...'
            kind = 'type' if name[0].isupper() else 'function'
            res[name] = {'label': name, 'type': kind, 'detail': sig}
            if deprecated: res[name].update(detail='deprecated', boost=-1)
            continue
        m = re.match(r'\s*pub (?:const|var) (\w+)\b(.*)', line)
        if m:
            name, rest = m.group(1), m.group(2)
            if name[0].isupper():
                kind = 'type'
            elif re.search(r'@import\("[^"]+"\)\.([a-z]\w*);', rest) or re.search(r'= [\w.]*\.([a-z]\w*);', rest) and not re.search(r'@import\("[^"]+"\);', rest):
                kind = 'function'
            else:
                kind = 'namespace' if '@import(' in rest else 'constant'
            res.setdefault(name, {'label': name, 'type': kind})
            if deprecated: res[name].update(detail='deprecated', boost=-1)
    return list(res.values())

def read(f):
    return open(os.path.join(src, f + '.zig')).read()

def inside(text, header):
    """The body of a generic type function, such as `pub fn Aligned(...) type {`."""
    start = text.index(header)
    end = text.index('\n    };\n}', start)
    return text[start:end]

ns = {}
ns['std'] = decls(read('std'), 0)
for name in ['mem', 'fmt', 'ascii', 'math', 'testing', 'debug', 'sort', 'heap', 'unicode', 'meta', 'enums']:
    ns['std.' + name] = decls(read(name), 0)
ns['std.ArrayList'] = decls(inside(read('array_list'), 'pub fn Aligned('), 8)
ns['std.AutoHashMap'] = decls(inside(read('hash_map'), 'pub fn HashMap('), 8)

text = read('zig/BuiltinFn')
builtins = []
for m in re.finditer(r'"(@\w+)",\s*\.\{(.*?)\n\s*\},', text, re.S):
    pc = re.search(r'param_count = (\d+)', m.group(2))
    builtins.append([m.group(1), int(pc.group(1)) if pc else -1])

with open(out, 'w') as f:
    f.write('// Generated from the Zig 0.17.0 standard library by bin/extract-std.py.\n')
    f.write('// It holds only public names and signatures.\n\n')
    f.write('export type StdEntry = { label: string; type: string; detail?: string; boost?: number }\n\n')
    f.write('export const stdNamespaces: Record<string, StdEntry[]> = ')
    f.write('{\n')
    for k, v in ns.items():
        f.write('  ' + json.dumps(k) + ': [\n')
        for e in v:
            f.write('    ' + json.dumps(e) + ',\n')
        f.write('  ],\n')
    f.write('}')
    f.write('\n\n// Each builtin with its number of arguments, or -1 if it takes any number.\n')
    f.write('export const builtins: [string, number][] = ')
    f.write(json.dumps(builtins))
    f.write('\n')
for k, v in ns.items():
    print(k, len(v))
