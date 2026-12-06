Orbyte source handoff

This branch stores the complete source snapshot as a gzip tar archive split into files under 1 MiB so GitHub accepts it. The snapshot includes the current beta web frontend, native SwiftUI and Skip source, shared mobile source, and SwiftUIWeb demo. It excludes backend implementations, deployment secrets/state, local build caches, installers, and rendered ad exports. API clients and contracts are kept.

Restore on macOS/Linux:
  cat orbyte-source.tar.gz.part-* > orbyte-source.tar.gz
  mkdir orbyte-source && tar -xzf orbyte-source.tar.gz -C orbyte-source

Then read `README.md` and the project instructions under `beta-repo/` and `native-source/`. This branch is separate from the deployment branches.
