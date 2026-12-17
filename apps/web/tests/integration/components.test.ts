import { beforeAll, describe, expect, it } from "vitest";
import { createShapeElement } from "@forma/canvas-core";
import { GET as listComponentsRoute, POST as createComponentRoute } from "@/app/api/components/route";
import {
  DELETE as deleteComponentRoute,
  PATCH as updateComponentRoute,
} from "@/app/api/components/[id]/route";
import { call, expectErrorShape, resetDatabase, signUp, type TestUser } from "./helpers";

let alice: TestUser;
let bob: TestUser;

beforeAll(async () => {
  await resetDatabase();
  alice = await signUp("Alice Designer");
  bob = await signUp("Bob Designer");
});

describe("reusable component library API", () => {
  it("requires authentication", async () => {
    expectErrorShape(
      await call(listComponentsRoute, { path: "/api/components" }),
      401,
      "UNAUTHORIZED",
    );
  });

  it("saves, normalises, lists, updates and deletes components per user", async () => {
    const shape = createShapeElement("rectangle", {
      id: "shape-a",
      x: 120,
      y: 80,
      z: "a1",
      width: 80,
      height: 40,
    });
    const created = await call(createComponentRoute, {
      method: "POST",
      path: "/api/components",
      cookie: alice.cookie,
      body: { name: "  Database icon ", description: "Cylinder", elements: [shape] },
    });
    expect(created.status).toBe(201);
    expect(created.json.data).toMatchObject({
      name: "Database icon",
      description: "Cylinder",
      width: 80,
      height: 40,
      elementCount: 1,
    });
    expect(created.json.data.elements[0]).toMatchObject({ id: "shape-a", x: 0, y: 0 });
    const id = created.json.data.id as string;

    const listed = await call(listComponentsRoute, {
      path: "/api/components",
      cookie: alice.cookie,
    });
    expect(listed.status).toBe(200);
    expect(listed.json.data.map((item: { id: string }) => item.id)).toEqual([id]);

    const bobList = await call(listComponentsRoute, {
      path: "/api/components",
      cookie: bob.cookie,
    });
    expect(bobList.json.data).toEqual([]);

    expectErrorShape(
      await call(updateComponentRoute, {
        method: "PATCH",
        path: `/api/components/${id}`,
        cookie: bob.cookie,
        params: { id },
        body: { name: "Stolen" },
      }),
      404,
      "NOT_FOUND",
    );
    expectErrorShape(
      await call(deleteComponentRoute, {
        method: "DELETE",
        path: `/api/components/${id}`,
        cookie: bob.cookie,
        params: { id },
      }),
      404,
      "NOT_FOUND",
    );

    const updated = await call(updateComponentRoute, {
      method: "PATCH",
      path: `/api/components/${id}`,
      cookie: alice.cookie,
      params: { id },
      body: { name: "Database", description: null },
    });
    expect(updated.status).toBe(200);
    expect(updated.json.data).toMatchObject({ name: "Database", description: null });

    const deleted = await call(deleteComponentRoute, {
      method: "DELETE",
      path: `/api/components/${id}`,
      cookie: alice.cookie,
      params: { id },
    });
    expect(deleted.status).toBe(200);
    const empty = await call(listComponentsRoute, {
      path: "/api/components",
      cookie: alice.cookie,
    });
    expect(empty.json.data).toEqual([]);
  });

  it("rejects empty descriptions and invalid element payloads", async () => {
    expectErrorShape(
      await call(createComponentRoute, {
        method: "POST",
        path: "/api/components",
        cookie: alice.cookie,
        body: { name: "", elements: [createShapeElement("rectangle", { id: "x", x: 0, y: 0, z: "a1" })] },
      }),
      422,
      "VALIDATION_ERROR",
    );
    expectErrorShape(
      await call(createComponentRoute, {
        method: "POST",
        path: "/api/components",
        cookie: alice.cookie,
        body: { name: "Bad", elements: [{ type: "rectangle" }] },
      }),
      422,
      "VALIDATION_ERROR",
    );
  });
});
