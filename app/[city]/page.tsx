import { notFound, redirect } from "next/navigation";
import { getCity } from "../../lib/cities";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ city: string }>;
};

/** The Coverage page was removed; the city home now opens the Plan Canvas. */
export default async function CityHome({ params }: PageProps) {
  const { city: slug } = await params;
  const city = await getCity(slug);
  if (!city) notFound();

  redirect(`/${city.id}/plan`);
}
