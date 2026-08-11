import EditorApp from "@/components/EditorApp";

export default async function EditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <EditorApp docId={id} />;
}
