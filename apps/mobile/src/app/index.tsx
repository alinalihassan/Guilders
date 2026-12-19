import { Redirect } from "expo-router";

import { useSession } from "@/lib/auth-client";

export default function Index() {
  const { data: session } = useSession();
  return <Redirect href={session ? "/(app)/(home)" : "/(auth)/sign-in"} />;
}
