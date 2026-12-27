#!/bin/sh
# Installs the Arbol CLI: curl -fsSL https://cli.getarbol.com/install.sh | sh
#
# It downloads the program for this machine from the project's GitHub releases, checks it against the release's
# SHA256SUMS, and puts it in ~/.local/bin. It asks for no password and sends nothing about you.
#   ARBOL_VERSION=7.0.0          installs that release instead of the latest
#   ARBOL_INSTALL_DIR=/some/bin  installs it there
set -eu

releases='https://github.com/getarbol/project-arbol-cli/releases'

fail() {
  echo "Error: $*" >&2
  exit 1
}

get() {
  curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location --retry 3 "$@"
}

# All of it is read before any of it runs, so a download that stops halfway does nothing.
main() {
  command -v curl >/dev/null 2>&1 || fail 'This needs curl.'
  command -v tar >/dev/null 2>&1 || fail 'This needs tar.'

  case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux) os=linux ;;
    *) fail 'This installs on macOS and Linux. On Windows, in PowerShell: irm https://cli.getarbol.com/install.ps1 | iex' ;;
  esac
  case "$(uname -m)" in
    arm64 | aarch64) cpu=arm64 ;;
    x86_64 | amd64) cpu=x64 ;;
    *) fail "There is no Arbol CLI for $(uname -m)." ;;
  esac
  # A terminal under Rosetta says that Apple silicon is Intel.
  if [ "$os" = darwin ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then
    cpu=arm64
  fi

  version="${ARBOL_VERSION:-}"
  version="${version#v}"
  if [ -z "$version" ]; then
    # `releases/latest` leads to `releases/tag/v<version>`.
    latest=$(get --output /dev/null --write-out '%{url_effective}' "$releases/latest") ||
      fail "Couldn't reach GitHub."
    version="${latest##*/v}"
  fi
  case "$version" in
    '' | *[!0-9.]*) fail 'There is no release with that version.' ;;
  esac

  folder="${ARBOL_INSTALL_DIR:-${HOME:?}/.local/bin}"
  archive="arbol-$os-$cpu.tar.gz"
  temporary=$(mktemp -d)
  trap 'rm -rf "$temporary"' EXIT
  trap 'exit 130' INT TERM

  echo "Downloading Arbol CLI $version for $os-$cpu"
  get --output "$temporary/$archive" "$releases/download/v$version/$archive" ||
    fail "Couldn't download $archive of $version."
  get --output "$temporary/SHA256SUMS" "$releases/download/v$version/SHA256SUMS" ||
    fail "Couldn't download the checksums of $version."

  wanted=$(awk -v name="$archive" '$2 == name { print $1 }' "$temporary/SHA256SUMS")
  if command -v sha256sum >/dev/null 2>&1; then
    sum=$(sha256sum "$temporary/$archive" | cut -d ' ' -f 1)
  else
    sum=$(shasum -a 256 "$temporary/$archive" | cut -d ' ' -f 1)
  fi
  [ -n "$wanted" ] && [ "$sum" = "$wanted" ] || fail "$archive is not the file the release lists. Nothing was installed."

  tar -xzf "$temporary/$archive" -C "$temporary" arbol
  mkdir -p "$folder" 2>/dev/null && [ -w "$folder" ] ||
    fail "Can't write to $folder. Choose another folder with ARBOL_INSTALL_DIR."
  # Renamed in place, so an arbol that is running goes on.
  cp "$temporary/arbol" "$folder/.arbol-new"
  chmod 755 "$folder/.arbol-new"
  mv -f "$folder/.arbol-new" "$folder/arbol"
  echo "Installed $folder/arbol"

  found=$(command -v arbol 2>/dev/null || true)
  if [ -z "$found" ]; then
    echo
    echo "$folder is not in your PATH. Add this line to your shell's startup file, and open a new terminal:"
    echo "  export PATH=\"$folder:\$PATH\""
  elif [ "$found" != "$folder/arbol" ]; then
    echo
    echo "Another arbol comes first in your PATH: $found"
    echo 'If npm installed it, remove it: npm uninstall --global @arbol-ai/cli'
  fi
  echo
  echo 'Log in with: arbol login'
}

main
