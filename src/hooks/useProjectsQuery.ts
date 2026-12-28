"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { portfolio, type ProjectItem } from "@/data/portfolio";

export const projectKeys = {
  all: ["projects"] as const,
  list: (search: string) => ["projects", { search: search.trim().toLowerCase() }] as const,
};

/**
 * Simulated async fetcher so this works with `output: "export"` static builds.
 * Swap the body with `fetch(...)` once you connect a live API endpoint.
 */
async function fetchProjects(search: string): Promise<ProjectItem[]> {
  await new Promise((resolve) => setTimeout(resolve, 400));

  const query = search.trim().toLowerCase();
  if (!query) return portfolio.projects;

  return portfolio.projects.filter((project) => {
    const haystack = [
      project.title,
      project.subtitle,
      project.problem,
      project.architecture,
      project.outcome,
      ...project.tags,
    ]
      .join(" ")
      .toLowerCase();

    return haystack.includes(query);
  });
}

export function useProjectsQuery(search = "") {
  return useQuery({
    queryKey: projectKeys.list(search),
    queryFn: () => fetchProjects(search),
    placeholderData: keepPreviousData,
  });
}
