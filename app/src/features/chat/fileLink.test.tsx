import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { FakeHost } from "../../lib/fakeHost";
import { HostProvider } from "../../store/context";
import { ShowFile } from "../files/showFile";
import { fileOf } from "./fileLink";
import { Markdown } from "./Markdown";

afterEach(cleanup);

test("a file link gives the path as the daemon writes it", () => {
  expect(fileOf("file:///C:/work/my%20site/home.html")).toBe("C:\\work\\my site\\home.html");
  expect(fileOf("file:///c:/work/a.ts#L12")).toBe("c:\\work\\a.ts");
  expect(fileOf("file:///home/ana/site/home.html")).toBe("/home/ana/site/home.html");
  expect(fileOf("file://server/share/a.txt")).toBeNull();
  expect(fileOf("file:///C:/50%")).toBeNull();
  expect(fileOf("https://a.test/file:///C:/x")).toBeNull();
  expect(fileOf(undefined)).toBeNull();
});

const reply = "Done: [home.html](file:///C:/work/home.html) and [this](javascript:alert(1)).";

test("in the chat it opens the file in the panel", () => {
  const show = vi.fn();
  render(
    <HostProvider host={new FakeHost()}>
      <ShowFile.Provider value={show}>
        <Markdown text={reply} />
      </ShowFile.Provider>
    </HostProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "home.html" }));
  expect(show).toHaveBeenCalledExactlyOnceWith("C:\\work\\home.html");
  // Any other scheme stays words.
  expect(screen.getByText("this").tagName).toBe("SPAN");
});

test("where there is no panel it is only words", () => {
  render(
    <HostProvider host={new FakeHost()}>
      <Markdown text={reply} />
    </HostProvider>,
  );
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByText("home.html").tagName).toBe("SPAN");
});
