import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useAuth } from "../../context/AuthContext";
import { api } from "../../services/api";
import { card, colors } from "../../services/values";
import type { RecordStackParams } from "./RecordStack";

type Recording = RecordStackParams["PreviewRecording"];
type Page = { recordings: Recording[]; next_offset: number | null };

export default function PreviousRecordings({ onPlay }: { onPlay: (clip: Recording) => void }) {
  const { user } = useAuth();
  const {
    data, isLoading, isError, isFetching, refetch,
    hasNextPage, fetchNextPage, isFetchingNextPage, isFetchNextPageError,
  } = useInfiniteQuery({
    queryKey: ["recordings", user?.id],
    enabled: !!user,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<Page>(`/record/videos?offset=${pageParam}`),
    getNextPageParam: (page) => page.next_offset,
    staleTime: 0,
    retry: 1,
  });

  const clips = data?.pages.flatMap(page => page.recordings) ?? [];
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text style={styles.title}>Previous recordings</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Refresh recordings"
          style={styles.refresh}
          disabled={isFetching}
          onPress={() => refetch()}
        >
          {isFetching && !isFetchingNextPage ? <ActivityIndicator color="white" /> :
            <Ionicons name="refresh" size={20} color="#bbb" />}
        </TouchableOpacity>
      </View>
      {isError && !isFetchNextPageError ? (
        <TouchableOpacity onPress={() => refetch()} style={styles.row} accessibilityRole="button">
          <Text style={styles.detail}>Couldn’t load recordings. Tap to retry.</Text>
        </TouchableOpacity>
      ) : !isLoading && !clips.length && !hasNextPage ? (
        <View style={styles.row}>
          <Ionicons name="film-outline" size={24} color="#aaa" />
          <Text style={styles.detail}>Your videos will appear here after analysis.</Text>
        </View>
      ) : null}
      {clips.map(clip => {
        const saved = new Date(clip.created_at);
        const date = saved.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
        const time = saved.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
        return (
          <TouchableOpacity
            key={clip.analysis_id}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel={`Play recording saved ${date} at ${time}`}
            onPress={() => onPlay(clip)}
          >
            <View style={styles.play}><Ionicons name="play" size={20} color="white" /></View>
            <View style={styles.info}>
              <Text style={styles.date}>{date}</Text>
              <Text style={styles.detail}>Saved at {time}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#aaa" />
          </TouchableOpacity>
        );
      })}
      {hasNextPage && (
        <TouchableOpacity
          style={styles.more}
          accessibilityRole="button"
          disabled={isFetching}
          onPress={() => fetchNextPage()}
        >
          {isFetchingNextPage ? <ActivityIndicator color="white" /> :
            <Text style={styles.date}>{isFetchNextPageError ? "Retry loading older videos" : "Show older recordings"}</Text>}
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 8, borderTopWidth: 1, borderColor: "#303030", paddingTop: 8, gap: 8 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: "white", fontWeight: "600", fontSize: 16 },
  refresh: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
  row: {
    flexDirection: "row", alignItems: "center", gap: 14, padding: card.padding,
    borderRadius: card.borderRadius, backgroundColor: card.cardBackgroundColor,
  },
  play: { backgroundColor: colors.purple, padding: 11, borderRadius: 24 },
  info: { flex: 1, gap: 4 },
  date: { fontWeight: "600", fontSize: 15, color: "white" },
  detail: { color: "#bbb", fontSize: 14, flexShrink: 1 },
  more: { paddingVertical: 14, alignItems: "center" },
});
