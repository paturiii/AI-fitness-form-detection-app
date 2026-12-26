import { createNativeStackNavigator } from "@react-navigation/native-stack";
import RecordScreen from "./RecordScreen";
import PreviewRecording from "./PreviewRecording";
import { colors } from "../../services/values";

export type RecordStackParams = {
  RecordScreen: undefined;
  PreviewRecording: { analysis_id: string; created_at: string };
};

const Stack = createNativeStackNavigator<RecordStackParams>();

export default function RecordStack() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="RecordScreen" component={RecordScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="PreviewRecording"
        component={PreviewRecording}
        options={{
          title: "Saved recording",
          headerStyle: { backgroundColor: colors.backgroundColor },
          headerTintColor: "white",
          headerBackTitle: "Record",
        }}
      />
    </Stack.Navigator>
  );
}
