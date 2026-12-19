import {
  AlertDialog,
  Column,
  Host,
  OutlinedTextField,
  Text,
  TextButton,
  useNativeState,
} from "@expo/ui/jetpack-compose";
import { fillMaxWidth } from "@expo/ui/jetpack-compose/modifiers";
import { useRef, useState } from "react";

import { useColorScheme } from "@/hooks/use-color-scheme";
import { colors } from "@/theme/colors";

import type { TextPromptOptions } from "./text-prompt.ios";

export type { TextPromptOptions };

/** Android: Material alert dialog with an outlined text field (`Alert.prompt` is iOS-only). */
export function useTextPrompt() {
  const [request, setRequest] = useState<TextPromptOptions & { resolve: (v?: string) => void }>();
  const value = useRef("");
  const text = useNativeState("");

  const close = (result?: string) => {
    request?.resolve(result);
    setRequest(undefined);
  };
  const scheme = useColorScheme();
  const prompt = (o: TextPromptOptions) =>
    new Promise<string | undefined>((resolve) => {
      value.current = o.defaultValue ?? "";
      text.set(value.current);
      setRequest({ ...o, resolve });
    });

  const dialog = request ? (
    <Host matchContents colorScheme={scheme}>
      <AlertDialog onDismissRequest={() => close()}>
        <AlertDialog.Title>
          <Text style={{ typography: "headlineSmall" }}>{request.title}</Text>
        </AlertDialog.Title>
        <AlertDialog.Text>
          <Column verticalArrangement={{ spacedBy: 12 }}>
            {request.message ? (
              <Text style={{ typography: "bodyMedium" }}>{request.message}</Text>
            ) : null}
            <OutlinedTextField
              value={text}
              onValueChange={(v) => (value.current = v)}
              autoFocus
              singleLine
              visualTransformation={request.secure ? "password" : "none"}
              keyboardOptions={{
                keyboardType: request.secure
                  ? "password"
                  : request.keyboardType === "email-address"
                    ? "email"
                    : request.keyboardType === "number-pad"
                      ? "number"
                      : "text",
                capitalization: "none",
                autoCorrectEnabled: false,
              }}
              modifiers={[fillMaxWidth()]}
            />
          </Column>
        </AlertDialog.Text>
        <AlertDialog.ConfirmButton>
          <TextButton
            onClick={() => close(value.current)}
            colors={request.destructive ? { contentColor: colors.destructive } : undefined}
          >
            <Text>{request.confirmLabel}</Text>
          </TextButton>
        </AlertDialog.ConfirmButton>
        <AlertDialog.DismissButton>
          <TextButton onClick={() => close()}>
            <Text>Cancel</Text>
          </TextButton>
        </AlertDialog.DismissButton>
      </AlertDialog>
    </Host>
  ) : null;

  return [dialog, prompt] as const;
}
