import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useEvent } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { colors } from "../../services/values";
import type { RecordStackParams } from "./RecordStack";

type Props = NativeStackScreenProps<RecordStackParams, "PreviewRecording">;

export default function PreviewRecording({ route }: Props) {
  const focused = useIsFocused();
  return (
    <View style={styles.screen}>
      <Text style={styles.date}>Saved {new Date(route.params.created_at).toLocaleString()}</Text>
      {focused && <Playback id={route.params.analysis_id} />}
    </View>
  );
}

function Playback({ id }: { id: string }) {
  const { user } = useAuth();
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ["recording-playback", user?.id, id],
    queryFn: () => api<{ video_url: string }>(`/record/video/${id}`),
    enabled: !!user,
    gcTime: 0,
    staleTime: 0,
    retry: 1,
  });
  if (isFetching) return <ActivityIndicator color="white" style={styles.player} />;
  if (isError || !data) return <PlaybackError retry={() => refetch()} />;
  return <ClipPlayer url={data.video_url} retry={() => refetch()} />;
}

function ClipPlayer({ url, retry }: { url: string; retry: () => void }) {
  const player = useVideoPlayer(url, p => p.play());
  const { status } = useEvent(player, "statusChange", { status: player.status });
  if (status === "error") return <PlaybackError retry={retry} />;
  return <VideoView player={player} style={styles.player} nativeControls contentFit="contain" />;
}

function PlaybackError({ retry }: { retry: () => void }) {
  return (
    <View style={styles.error}>
      <Text style={styles.date}>Couldn’t play this recording.</Text>
      <TouchableOpacity accessibilityRole="button" onPress={retry} style={styles.retry}>
        <Text style={styles.label}>Try again</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.backgroundColor },
  player: { flex: 1, backgroundColor: "black" },
  date: { padding: 16, color: "#ccc", textAlign: "center" },
  error: { flex: 1, justifyContent: "center", alignItems: "center" },
  retry: { backgroundColor: colors.purple, paddingVertical: 14, paddingHorizontal: 24, borderRadius: 12 },
  label: { color: "white", fontWeight: "600" },
});
