import { createFileRoute } from "@tanstack/react-router";

import { RulesForm } from "./rules-form";

export const Route = createFileRoute("/(pages)/(protected)/settings/rules/")({
  head: () => ({ meta: [{ title: "Rules · Guilders" }] }),
  component: RulesForm,
});
