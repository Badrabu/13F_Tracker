export function PageHeader({ eyebrow, title, sentence }: { eyebrow: string; title: string; sentence: string }) {
  return (
    <div>
      <div className="eyebrow">{eyebrow}</div>
      <p className="page-title">{title}</p>
      <p>{sentence}</p>
    </div>
  );
}
