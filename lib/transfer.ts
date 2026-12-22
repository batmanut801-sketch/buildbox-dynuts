import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

/** Saves bytes as a file and opens the phone's share/save dialog (a download in the web preview). */
export async function shareBytes(fileName: string, bytes: Uint8Array, mimeType = "application/zip", uti = "public.zip-archive"): Promise<void> {
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeType }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
  const file = new FileSystem.File(FileSystem.Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: "Export project", UTI: uti });
}

/** Lets the person choose an archive; returns null when they cancel. */
export async function pickArchive(): Promise<{ name: string; bytes: Uint8Array } | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ["application/zip", "application/x-zip-compressed", "application/octet-stream"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  if (Platform.OS === "web") {
    if (!a.file) throw new Error("Could not read the chosen file.");
    return { name: a.name, bytes: new Uint8Array(await a.file.arrayBuffer()) };
  }
  return { name: a.name, bytes: await new FileSystem.File(a.uri).bytes() };
}

/** Lets the person choose a backup file; returns its text, or null when they cancel. */
export async function pickBackupText(): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ["application/json", "text/plain", "application/octet-stream"], copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  if (Platform.OS === "web") {
    if (!a.file) throw new Error("Could not read the chosen file.");
    return await a.file.text();
  }
  return await new FileSystem.File(a.uri).text();
}
