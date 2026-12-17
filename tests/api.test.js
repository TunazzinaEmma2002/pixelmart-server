
import test from "node:test";
import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config/env.js";

const createMemoryDb = () => {
  const store = new Map();

  const getRows = (name) => {
    if (!store.has(name)) store.set(name, []);
    return store.get(name);
  };

  const matchFilter = (doc, filter = {}) => {
    if (!filter || Object.keys(filter).length === 0) {
      return true;
    }

    for (const [key, value] of Object.entries(filter)) {
      if (key === "$or") {
        if (
          !Array.isArray(value) ||
          !value.some((subFilter) => matchFilter(doc, subFilter))
        ) {
          return false;
        }

        continue;
      }

      const docValue = doc[key];

      if (
        value &&
        typeof value === "object" &&
        !(value instanceof ObjectId) &&
        !Array.isArray(value)
      ) {
        if (value.$regex) {
          const regex =
            value.$regex instanceof RegExp
              ? value.$regex
              : new RegExp(value.$regex, value.$options || "");

          if (!regex.test(String(docValue ?? ""))) {
            return false;
          }
        } else {
          return false;
        }
      } else {
        if (String(docValue) !== String(value)) {
          return false;
        }
      }
    }

    return true;
  };

  return {
    collection(name) {
      return {
        async insertOne(doc) {
          const row = {
            _id: doc._id || new ObjectId(),
            ...doc,
          };

          getRows(name).push(row);

          return {
            insertedId: row._id,
            acknowledged: true,
          };
        },

        async findOne(filter = {}) {
          return (
            getRows(name).find((doc) => matchFilter(doc, filter)) ?? null
          );
        },

        find(filter = {}) {
          const rows = getRows(name).filter((doc) =>
            matchFilter(doc, filter)
          );

          return {
            async toArray() {
              return rows;
            },
          };
        },
      };
    },
  };
};

const config = loadConfig({
  CLIENT_URL: "http://localhost:3000",
});

const db = createMemoryDb();

const app = createApp({
  config,
  getDb: async () => db,
});

const server = app.listen(0);

const base = `http://127.0.0.1:${server.address().port}/api`;

test.after(() => {
  server.close();
});

test("categories list and duplicate 409 check", async () => {
  await db.collection("categories").insertOne({
    name: "UI Kits",
    slug: "ui-kits",
    active: true,
  });

  await db.collection("categories").insertOne({
    name: "Hidden",
    slug: "hidden",
    active: false,
  });

  const listRes = await fetch(`${base}/categories`);
  const listBody = await listRes.json();

  assert.equal(listRes.status, 200);
  assert.equal(listBody.data.length, 1);

  const firstCreate = await fetch(`${base}/admin/categories`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "Fonts",
    }),
  });

  assert.equal(firstCreate.status, 201);

  const dupCreate = await fetch(`${base}/admin/categories`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "Fonts",
    }),
  });

  assert.equal(dupCreate.status, 409);

  const dupBody = await dupCreate.json();

  assert.equal(dupBody.message, "Category already exists");
});
