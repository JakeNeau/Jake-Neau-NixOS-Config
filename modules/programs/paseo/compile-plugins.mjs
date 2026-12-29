const [paseoRoot, paseoVersion, ...pluginDirectories] = process.argv.slice(2);

const { compileDirectoryPlugin } = await import(
  `${paseoRoot}/packages/server/dist/server/server/plugins/compiler-build.js`
);

for (const directory of pluginDirectories) {
  const { manifest } = await compileDirectoryPlugin(directory, paseoVersion);
  console.log(`compiled ${manifest.id}`);
}

// Paseo's compiler keeps an esbuild child alive, which would hang the build.
process.exit(0);
