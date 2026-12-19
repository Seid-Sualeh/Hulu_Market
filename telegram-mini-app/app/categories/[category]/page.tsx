import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CategoryListingsPage from "@/components/CategoryListingsPage";
import { MARKETPLACE_CATEGORIES } from "@/lib/constants";

interface CategoryPageProps {
  params: Promise<{ category: string }>;
}

function findCategory(categorySlug: string) {
  return MARKETPLACE_CATEGORIES.find(
    (category) => category.routeSlug === categorySlug
  );
}

export function generateStaticParams() {
  return MARKETPLACE_CATEGORIES.map((category) => ({
    category: category.routeSlug,
  }));
}

export async function generateMetadata({
  params,
}: CategoryPageProps): Promise<Metadata> {
  const { category: categorySlug } = await params;
  const category = findCategory(categorySlug);
  return {
    title: category
      ? `${category.title} | Hulu Market`
      : "Marketplace Category | Hulu Market",
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { category: categorySlug } = await params;
  const category = findCategory(categorySlug);
  if (!category) notFound();

  return <CategoryListingsPage category={category} />;
}
