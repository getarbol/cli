# Installs the Arbol CLI on Windows: irm https://cli.getarbol.com/install.ps1 | iex
#
# It downloads the program from the project's GitHub releases, checks it against the release's SHA256SUMS, and puts it in
# %LOCALAPPDATA%\Programs\Arbol, which it adds to your PATH. It needs no administrator and sends nothing about you.
#   $env:ARBOL_VERSION = '7.0.0'          installs that release instead of the latest
#   $env:ARBOL_INSTALL_DIR = 'C:\tools'   installs it there
& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    $releases = 'https://github.com/getarbol/project-arbol-cli/releases'
    # Windows on ARM runs it too.
    $archive = 'arbol-windows-x64.tar.gz'
    $folder = if ($env:ARBOL_INSTALL_DIR) { $env:ARBOL_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA 'Programs\Arbol' }
    $from = if ($env:ARBOL_VERSION) { "$releases/download/v$($env:ARBOL_VERSION.TrimStart('v'))" } else { "$releases/latest/download" }

    $temporary = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid())
    New-Item -ItemType Directory -Path $temporary | Out-Null
    try {
        Write-Host 'Downloading Arbol CLI for Windows'
        foreach ($file in $archive, 'SHA256SUMS') {
            Invoke-WebRequest -UseBasicParsing "$from/$file" -OutFile (Join-Path $temporary $file)
        }
        $line = Get-Content (Join-Path $temporary 'SHA256SUMS') | Where-Object { $_.EndsWith("  $archive") }
        $sum = (Get-FileHash -Algorithm SHA256 (Join-Path $temporary $archive)).Hash
        if (-not $line -or $sum -ne $line.Split(' ')[0]) {
            throw "$archive is not the file the release lists. Nothing was installed."
        }
        & "$env:SystemRoot\System32\tar.exe" -xzf (Join-Path $temporary $archive) -C $temporary arbol.exe
        if ($LASTEXITCODE -ne 0) { throw "Couldn't open $archive." }

        New-Item -ItemType Directory -Force -Path $folder | Out-Null
        $program = Join-Path $folder 'arbol.exe'
        # Windows renames a program that runs, and does not replace it.
        $old = Join-Path $folder '.arbol-old.exe'
        Remove-Item -Force -ErrorAction SilentlyContinue $old
        if (Test-Path $program) { Move-Item -Force $program $old }
        Move-Item (Join-Path $temporary 'arbol.exe') $program
        Remove-Item -Force -ErrorAction SilentlyContinue $old
        Write-Host "Installed $program"
    }
    finally {
        Remove-Item -Recurse -Force $temporary
    }

    $path = [Environment]::GetEnvironmentVariable('Path', 'User')
    if (($path -split ';') -notcontains $folder) {
        [Environment]::SetEnvironmentVariable('Path', (@($path, $folder) | Where-Object { $_ }) -join ';', 'User')
        $env:Path = "$env:Path;$folder"
        Write-Host 'Added it to your PATH. Terminals already open need to be opened again.'
    }
    Write-Host 'Log in with: arbol login'
}
