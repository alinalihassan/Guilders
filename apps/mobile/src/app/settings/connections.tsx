import { ActivityIndicator, Alert, Linking, Text } from "react-native";

import { EmptyState } from "@/components/empty-state";
import { MerchantLogo } from "@/components/logos";
import { RowsSkeleton } from "@/components/skeleton";
import { Button, Card, Note, Row, Screen, Section } from "@/components/ui";
import { useRefresh } from "@/hooks/use-refresh";
import { DASHBOARD_URL } from "@/lib/config";
import { formatAgo } from "@/lib/format-time";
import {
  type Connection,
  isUpdating,
  useDisconnect,
  useInstitutionConnections,
  useSyncConnection,
} from "@/lib/queries/useConnections";
import { colors } from "@/theme/colors";

function status(connection: Connection): string {
  if (connection.sync_status === "queued") return "Waiting to update";
  if (connection.sync_status === "running") return "Updating…";
  if (connection.sync_status === "failed") return connection.sync_error ?? "The last update failed";
  if (connection.broken) return "Needs to be connected again on the web";
  return connection.last_synced_at
    ? `Updated ${formatAgo(new Date(connection.last_synced_at))}`
    : "Not updated yet";
}

export default function Connections() {
  const { data, isLoading } = useInstitutionConnections();
  const sync = useSyncConnection();
  const disconnect = useDisconnect();
  const refresh = useRefresh();
  const openWeb = () => void Linking.openURL(`${DASHBOARD_URL}/settings/connections`);

  return (
    <Screen {...refresh} contentContainerStyle={data?.length ? undefined : { flexGrow: 1 }}>
      {isLoading ? (
        <Card>
          <RowsSkeleton rows={3} />
        </Card>
      ) : !data?.length ? (
        <EmptyState
          symbol="link"
          title="No connections"
          message="Connect a bank or broker on the web dashboard with your own key. Its accounts then show up here and stay up to date."
          action={{ label: "Open Web Dashboard", onPress: openWeb }}
        />
      ) : (
        <>
          <Section inset={64}>
            {data.map((connection) => (
              <Row
                key={connection.id}
                title={connection.institution.name}
                subtitle={status(connection)}
                leading={
                  <MerchantLogo
                    name={connection.institution.name}
                    logoUrl={connection.institution.logo_url}
                  />
                }
                trailing={
                  isUpdating(connection) ? (
                    <ActivityIndicator />
                  ) : (
                    <Text
                      accessibilityRole="button"
                      onPress={() => sync.mutate(connection)}
                      style={{ fontSize: 16, color: colors.accent, paddingVertical: 8 }}
                    >
                      Update
                    </Text>
                  )
                }
                onLongPress={() =>
                  Alert.alert(
                    `Disconnect ${connection.institution.name}?`,
                    "Its accounts and transactions are removed.",
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Disconnect",
                        style: "destructive",
                        onPress: () => disconnect.mutate(connection),
                      },
                    ],
                  )
                }
              />
            ))}
          </Section>
          <Note style={{ textAlign: "center" }}>
            Hold a connection to disconnect it. New ones are added on the web dashboard.
          </Note>
          <Button variant="tinted" title="Open Web Dashboard" onPress={openWeb} />
        </>
      )}
    </Screen>
  );
}
