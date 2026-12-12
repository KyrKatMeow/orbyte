const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('@expo/config-plugins');

/**
 * Xcode 26's Swift 6.2 checker otherwise rejects Expo Modules JSI's borrowed
 * JSI slot pointer being captured by JavaScriptActor.assumeIsolated. The slot
 * wrapper is scoped to this synchronous call and never escapes the allocation.
 */
module.exports = function withExpoJSISwiftConcurrencyFix(config) {
  return withDangerousMod(config, [
    'ios',
    (config) => {
      const sourcePath = path.join(
        config.modRequest.projectRoot,
        'node_modules/expo-modules-jsi/apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptObject.swift'
      );
      if (!fs.existsSync(sourcePath)) {
        throw new Error(`Expected Expo Modules JSI source at ${sourcePath}`);
      }

      let source = fs.readFileSync(sourcePath, 'utf8');
      const oldBlock = `    // The isolated closure below runs synchronously on this thread.\n    nonisolated(unsafe) let slot = buffer.baseAddress!\n    expo.emplaceUndefined(slot)\n    defer {\n      expo.destroyValues(slot, 1)\n    }`;
      const newBlock = `    // The isolated closure below runs synchronously on this thread.\n    nonisolated(unsafe) let rawSlot = buffer.baseAddress!\n    let slot = JavaScriptValue.Slot(rawSlot)\n    expo.emplaceUndefined(rawSlot)\n    defer {\n      expo.destroyValues(rawSlot, 1)\n    }`;

      if (source.includes(oldBlock)) {
        source = source.replace(oldBlock, newBlock);
        source = source.replace('try encode(JavaScriptValue.Slot(slot), runtime)', 'try encode(slot, runtime)');
        source = source.replace('body(slot.pointee)', 'body(rawSlot.pointee)');
      } else if (!source.includes('nonisolated(unsafe) let rawSlot = buffer.baseAddress!')) {
        throw new Error('Expo Modules JSI source changed; review the Swift concurrency patch before building.');
      }
      fs.writeFileSync(sourcePath, source);

      const slotPath = path.join(
        config.modRequest.projectRoot,
        'node_modules/expo-modules-jsi/apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptValue+Slot.swift'
      );
      if (fs.existsSync(slotPath)) {
        let slotSource = fs.readFileSync(slotPath, 'utf8');
        slotSource = slotSource.replace(
          'public struct Slot: ~Copyable {',
          'public struct Slot: ~Copyable, @unchecked Sendable {'
        );
        fs.writeFileSync(slotPath, slotSource);
      }

      return config;
    },
  ]);
};
