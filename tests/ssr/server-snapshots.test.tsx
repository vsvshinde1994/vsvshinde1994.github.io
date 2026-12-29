// @vitest-environment node
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ContentAgentPanel } from "@/components/ContentAgentDrawer";
import { EventLoopGame } from "@/components/EventLoopGame";
import { PortfolioPreviewProvider } from "@/components/PortfolioPreviewProvider";

describe("SSR getServerSnapshot & typeof window === undefined guards", () => {
  it("renders PortfolioPreviewProvider, EventLoopGame, and ContentAgentPanel on the server cleanly", () => {
    const html1 = renderToString(
      <PortfolioPreviewProvider>
        <ContentAgentPanel embedded />
      </PortfolioPreviewProvider>,
    );
    expect(html1).toContain("Site Content");

    const html2 = renderToString(<EventLoopGame />);
    expect(html2).toContain("JS Event Loop Visualizer");
  });
});
