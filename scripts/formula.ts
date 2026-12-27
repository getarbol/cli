/**
 * The Homebrew formula of a release, which Publish writes to getarbol/homebrew-tap as Formula/arbol.rb. It installs the
 * programs of the GitHub release, so nothing is built on the machine that installs it.
 */
export const formula = (version: string, sums: ReadonlyMap<string, string>): string => {
  const source = (platform: string) => {
    const archive = `arbol-${platform}.tar.gz`;
    const sum = sums.get(archive);
    if (!sum) {
      throw new Error(`The release has no ${archive}`);
    }
    return `url "https://github.com/getarbol/project-arbol-cli/releases/download/v${version}/${archive}"
      sha256 "${sum}"`;
  };
  return `# Written by the Publish workflow of https://github.com/getarbol/project-arbol-cli. Do not edit.
class Arbol < Formula
  desc "Arbol API from your terminal, a script or an AI agent"
  homepage "https://cli.getarbol.com"
  version "${version}"
  license "Apache-2.0"

  on_macos do
    on_arm do
      ${source('darwin-arm64')}
    end
    on_intel do
      ${source('darwin-x64')}
    end
  end

  on_linux do
    on_arm do
      ${source('linux-arm64')}
    end
    on_intel do
      ${source('linux-x64')}
    end
  end

  def install
    bin.install "arbol"
    generate_completions_from_executable(bin/"arbol", "completion")
  end

  test do
    assert_equal version.to_s, shell_output("#{bin}/arbol --version").strip
  end
end
`;
};
