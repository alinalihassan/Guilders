import { Alert, type KeyboardTypeOptions } from "react-native";

export type TextPromptOptions = {
  title: string;
  message?: string;
  confirmLabel: string;
  destructive?: boolean;
  secure?: boolean;
  defaultValue?: string;
  keyboardType?: KeyboardTypeOptions;
};

/** Text input dialog; resolves the entered text, or undefined on cancel. iOS: `Alert.prompt`. */
export function useTextPrompt() {
  const prompt = (o: TextPromptOptions) =>
    new Promise<string | undefined>((resolve) =>
      Alert.prompt(
        o.title,
        o.message,
        [
          { text: "Cancel", style: "cancel", onPress: () => resolve(undefined) },
          {
            text: o.confirmLabel,
            style: o.destructive ? "destructive" : "default",
            onPress: (value) => resolve(value ?? ""),
          },
        ],
        o.secure ? "secure-text" : "plain-text",
        o.defaultValue,
        o.keyboardType,
      ),
    );
  return [null, prompt] as const;
}
