import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { signedUsd } from "@shared/charts";
import type { HomeCard } from "@shared/home";

export type HomePayload = {
  period: string;
  previousPeriod: string;
  title: string;
  sentence: string;
  fundCount: number;
  cards: HomeCard[];
};

export function HomeView({ period, scope }: { period: string; scope: string }) {
  const home = useQuery<HomePayload>({
    queryKey: ["/api/home", period, scope],
    queryFn: async () => (await apiRequest("GET", `/api/home?scope=${scope}${period ? `&period=${encodeURIComponent(period)}` : ""}`)).json(),
  });
  if (home.isLoading) return <p data-testid="home-loading">Reading the stored filings…</p>;
  if (home.isError || !home.data) return <p>This quarter's summary is not available. The filings pages are unchanged.</p>;
  const data = home.data;
  return (
    <section className="home-view" data-testid="home-view">
      <div className="eyebrow">This quarter in 30 seconds</div>
      <h1>{data.title}</h1>
      <p>{data.sentence}</p>
      <div className="home-cards">
        {data.cards.map((card) => (
          <article key={card.id} className="home-card" data-testid={`home-${card.id}`}>
            <p>{card.sentence}</p>
            <strong>{signedUsd(card.value)}</strong>
            <svg className="spark" viewBox="0 0 80 24" aria-hidden="true">
              <path d={spark(card.value)} fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
            <a href={card.href}>See the chart</a>
            <a href={card.filingsHref}>See the filings</a>
            {card.note && <p className="fine">{card.note}</p>}
          </article>
        ))}
      </div>
      <div className="home-explore">
        <a href="#/rotation">Sectors</a>
        <a href="#/stocks">Stocks</a>
        <a href="#/funds">Funds</a>
      </div>
    </section>
  );
}

function spark(value: number): string {
  const end = value >= 0 ? 6 : 18;
  return `M2 12 L28 12 L52 ${end} L78 ${end}`;
}
