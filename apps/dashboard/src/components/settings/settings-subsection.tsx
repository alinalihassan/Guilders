import { Panel } from "@/components/common/panel";

interface SettingsSubsectionProps {
  title: string;
  description?: string;
  children: React.ReactNode;
}

export function SettingsSubsection({ title, description, children }: SettingsSubsectionProps) {
  return (
    <Panel>
      <h3 className="font-semibold tracking-tight">{title}</h3>
      {description && (
        <p className="text-muted-foreground mt-1 text-sm text-pretty">{description}</p>
      )}
      <div className="mt-5">{children}</div>
    </Panel>
  );
}
