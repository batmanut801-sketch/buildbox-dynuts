import { Pressable, ScrollView, StyleSheet, Text } from "react-native";

import { Colors, Radius } from "@/constants/theme";
import { Fonts } from "@/constants/Typography";

export const IOS_VERSIONS = ["14.0", "15.0", "16.5", "17.0", "18.0"];
export const NAME_IDEAS = ["MyTweak", "DockTweak", "SpringHook", "UIEnhancer", "CoreLib"];
export const BUNDLE_PREFIXES = ["com.example", "com.yourname", "me.dev", "net.tweaks"];

/** Bundle ID for a prefix and a project name, in reverse-DNS form. */
export const bundleFor = (prefix: string, slugged: string) => `${prefix.trim().replace(/\.$/, "")}.${slugged.toLowerCase()}`;

/** A row of tap-to-fill chips under a field. */
export function QuickFill({ options, value, onPick, testID, mono }: {
  options: string[]; value?: string; onPick: (v: string) => void; testID: string; mono?: boolean;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={s.row} contentContainerStyle={s.content} testID={testID}>
      {options.map((o) => {
        const active = o === value;
        return (
          <Pressable key={o} testID={`${testID}-${o}`} accessibilityRole="button" accessibilityLabel={`Fill ${o}`} onPress={() => onPick(o)} style={[s.chip, active && s.active]}>
            <Text style={[s.text, mono && { fontFamily: Fonts.mono }, active && { color: Colors.accent }]}>{o}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  row: { flexGrow: 0, flexShrink: 0, marginTop: -4 },
  content: { gap: 8, paddingVertical: 2 },
  chip: { minHeight: 44, paddingHorizontal: 14, justifyContent: "center", borderRadius: Radius.card, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.elevated },
  active: { borderColor: Colors.accent, backgroundColor: "rgba(47,129,247,0.12)" },
  text: { color: Colors.text, fontSize: 14, fontWeight: "600" },
});
