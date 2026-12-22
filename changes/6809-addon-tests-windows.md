---
section: contributors
---
- The addon's Lua tests run on Windows. The stubs' folder lost the `\\?\` a
  canonical path begins with before it went on `package.path`, whose `?`
  stood for a module's name there, and ten tests that read a source's path
  with a `/` read it with either separator (#6809).
