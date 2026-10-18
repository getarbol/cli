#!/bin/sh
# Installs the Arbol CLI, @arbol-ai/cli, from npm: curl -fsSL https://cli.getarbol.com/install.sh | sh
# It needs Node.js 26 or newer and npm. Run it again to update. ARBOL_VERSION=<version> installs that
# release instead of the latest. It runs only node and npm, and sends nothing anywhere else.
set -eu

package='@arbol-ai/cli'

fail() {
  echo "arbol install: $*" >&2
  exit 1
}

command -v node >/dev/null 2>&1 || fail "the Arbol CLI needs Node.js 26 or newer: https://nodejs.org"
major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || true)
case "$major" in
  '' | *[!0-9]*) fail "could not read the version of $(command -v node)" ;;
esac
[ "$major" -ge 26 ] || fail "the Arbol CLI needs Node.js 26 or newer; this is $(node -v): https://nodejs.org"

version="${ARBOL_VERSION:-latest}"
case "$version" in
  latest) ;;
  *[!0-9.]* | .* | *. | *..*) fail "ARBOL_VERSION must be a release such as 1.20261018.212151" ;;
esac

if ! command -v npm >/dev/null 2>&1; then
  echo "npm was not found next to Node.js $(node -v). Install npm, then the Arbol CLI with:" >&2
  echo "  npm install --global $package@$version" >&2
  exit 1
fi

# The CLI's former package installs the same `arbol` command, which npm would refuse to overwrite.
if npm ls --global --depth=0 @getarbol/cli >/dev/null 2>&1; then
  echo "Removing @getarbol/cli, the CLI's former package."
  npm uninstall --global @getarbol/cli || fail "could not remove @getarbol/cli: npm uninstall --global @getarbol/cli"
fi

if ! npm install --global "$package@$version"; then
  prefix=$(npm prefix --global 2>/dev/null || true)
  if [ -n "$prefix" ] && [ ! -w "$prefix" ]; then
    echo "npm's global directory, $prefix, is not writable by $(id -un)." >&2
    echo "Use a Node.js version manager (fnm, nvm, mise) or a prefix of your own, then run this again:" >&2
    echo "  npm config set prefix ~/.local" >&2
  fi
  fail "npm install --global $package@$version failed"
fi

bin="$(npm prefix --global)/bin"
echo "Installed $("$bin/arbol" --version 2>/dev/null || echo "$package@$version") at $bin/arbol."

found=$(command -v arbol 2>/dev/null || true)
if [ -z "$found" ]; then
  echo "Add $bin to your PATH, for example: echo 'export PATH=\"$bin:\$PATH\"' >> ~/.zshrc" >&2
elif [ "$found" != "$bin/arbol" ]; then
  # The former install.sh linked ~/.local/bin/arbol to <dir>/arbol/<version>/arbol.mjs.
  target=$(readlink "$found" 2>/dev/null || true)
  case "$target" in
    */arbol/[0-9]*.[0-9]*.[0-9]*/arbol.mjs)
      rm -f "$found"
      echo "Removed $found, which the former install script linked to $target."
      echo "Its files can go too: rm -r '${target%/*/arbol.mjs}'"
      ;;
    *)
      echo "Another arbol comes first on your PATH: $found. Remove it, or put $bin before it." >&2
      ;;
  esac
fi
echo "Sign in with: arbol auth login"
