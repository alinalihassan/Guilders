import type { Account, Rule, Transaction } from "@guilders/api/types";

import type { RuleDraft } from "@/lib/rules";

import type { StateSlice } from ".";

export type DialogState =
  | {
      type: "command";
      pages: string[];
    }
  | {
      type: "addAccount";
    }
  | {
      type: "addHolding";
      /** The investment account it goes in. */
      accountId: number;
    }
  | {
      type: "editAccount";
      account: Account | null;
    }
  | {
      type: "editTransaction";
      transaction: Transaction | null;
      /** The list it was opened from, for going to the previous and next one. */
      siblings?: Transaction[];
    }
  | {
      type: "addTransaction";
      accountId?: number;
    }
  | {
      type: "import";
      accountId?: number;
      /** Already chosen, by dropping it on the page. */
      file?: File;
    }
  | {
      type: "mfa";
    }
  | {
      type: "shortcuts";
    }
  | {
      type: "addRecurring";
    }
  | {
      type: "recurring";
      /** Which recurring payment, by its key. */
      id: string;
    }
  | {
      type: "rule";
      /** The rule to change. Without one a new rule is made. */
      rule?: Rule;
      /** What a new rule starts with. */
      draft?: RuleDraft;
      /** The payment a new rule is made from, and texts of it that can be looked for. */
      from?: { id: number; choices: string[] };
    }
  | {
      type: "confirmation";
      title?: string;
      description?: string;
      confirmText?: string;
      cancelText?: string;
      variant?: "default" | "destructive";
      /** It stays open until this is done, and when it fails. */
      onConfirm: () => unknown;
    }
  | {
      type: "inputPrompt";
      title?: string;
      description?: string;
      placeholder?: string;
      defaultValue?: string;
      confirmText?: string;
      cancelText?: string;
      inputType?: "text" | "password";
      validate?: (value: string) => string | null;
      onConfirm: (value: string) => void;
      onCancel?: () => void;
    };

export type DialogWithState = DialogState & { isOpen: boolean };

export type DialogsState = {
  dialogs: DialogWithState[];
};

export type DialogActions = {
  openDialog: (dialog: DialogState) => void;
  closeDialog: (type: DialogState["type"]) => void;
  updateDialog: (dialog: DialogState) => void;
};

export const CLOSE_DELAY_MS = 300;
const closeTimeouts: Partial<Record<DialogState["type"], ReturnType<typeof setTimeout>>> = {};

export const createDialogStore: StateSlice<DialogsState & DialogActions> = (set, _get) => ({
  dialogs: [],
  openDialog: (dialog) => {
    if (closeTimeouts[dialog.type]) {
      clearTimeout(closeTimeouts[dialog.type]);
      delete closeTimeouts[dialog.type];
    }
    set((state) => ({
      dialogs: [
        ...state.dialogs.filter((d) => d.type !== dialog.type),
        { ...dialog, isOpen: true },
      ],
    }));
  },
  closeDialog: (type) => {
    if (closeTimeouts[type]) return;
    set((state) => ({
      dialogs: state.dialogs.map((d) => (d.type === type ? { ...d, isOpen: false } : d)),
    }));
    closeTimeouts[type] = setTimeout(() => {
      delete closeTimeouts[type];
      set((state) => ({ dialogs: state.dialogs.filter((d) => d.type !== type) }));
    }, CLOSE_DELAY_MS);
  },
  updateDialog: (dialog) =>
    set((state) => ({
      dialogs: state.dialogs.map((d) =>
        d.type === dialog.type ? { ...d, ...dialog, isOpen: d.isOpen } : d,
      ),
    })),
});
