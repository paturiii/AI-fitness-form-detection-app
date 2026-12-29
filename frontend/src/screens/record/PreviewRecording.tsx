import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useEvent } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import FormDetails, { type AnalysisSummary } from "./FormDetails";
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
  return <ClipPlayer id={id} url={data.video_url} retry={() => refetch()} />;
}

type Report = {
  exercise: string;
  summary: AnalysisSummary;
  recalculated: boolean;
};

function ClipPlayer({ id, url, retry }: { id: string; url: string; retry: () => void }) {
  const { user } = useAuth();
  const player = useVideoPlayer(url, p => p.play());
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const { data, isError, refetch } = useQuery({
    queryKey: ["recording-report", user?.id, id],
    queryFn: () => api<Report>(`/record/video/${id}/analysis`, { method: "POST" }),
    enabled: !!user,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });

  return (
    <>
      <View style={styles.videoArea}>
        {status === "error" ? <PlaybackError retry={retry} /> : (
          <VideoView player={player} style={styles.player} nativeControls contentFit="contain" />
        )}
      </View>
      <ScrollView style={styles.details} contentContainerStyle={styles.content}>
        {data ? (
          <>
            <Text style={styles.heading}>{data.exercise === "push_up" ? "Push-up" : data.exercise === "deadlift" ? "Deadlift" : data.exercise} form</Text>
            {data.recalculated && (
              <Text style={styles.note}>Recalculated from the saved video. Results may differ from the original overlay.</Text>
            )}
            <FormDetails summary={data.summary} onSeek={status === "error" ? undefined : seconds => {
              player.currentTime = seconds;
              player.play();
            }} />
          </>
        ) : isError ? (
          <View style={styles.error}>
            <Text style={styles.date}>Couldn’t load form details.</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => refetch()} style={styles.retry}>
              <Text style={styles.label}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.error}>
            <ActivityIndicator color="white" />
            <Text style={styles.date}>Loading form details. Older videos may take longer to analyze.</Text>
          </View>
        )}
      </ScrollView>
    </>
  );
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
  videoArea: { flex: 1, backgroundColor: "black" },
  details: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  heading: { color: "white", fontSize: 20, fontWeight: "700", marginBottom: 10 },
  note: { color: "#ccc", fontSize: 13, lineHeight: 19, marginBottom: 12 },
  player: { flex: 1, backgroundColor: "black" },
  date: { padding: 16, color: "#ccc", textAlign: "center" },
  error: { flex: 1, justifyContent: "center", alignItems: "center" },
  retry: { backgroundColor: colors.purple, paddingVertical: 14, paddingHorizontal: 24, borderRadius: 12 },
  label: { color: "white", fontWeight: "600" },
});
