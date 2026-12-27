import { Card, Page } from '../components/ui.tsx';

export function ComingLater({ title, text }: { title: string; text: string }) {
  return (
    <Page title={title}>
      <Card className="p-6 text-center text-muted">{text}</Card>
    </Page>
  );
}
