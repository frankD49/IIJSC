/// <reference path="../pb_data/types.d.ts" />

// contact_links — the RCF (Registry Contact Finder) companion collection.
// Deliberately outside the export set: holds the code↔phone linkage the
// registry itself must not carry. Reachable by any authenticated staff user.

const AUTHED = '@request.auth.id != ""';

const withTs = (c) => {
  c.fields.add(
    new Field({ name: "created", type: "autodate", onCreate: true, onUpdate: false }),
    new Field({ name: "updated", type: "autodate", onCreate: true, onUpdate: true }),
  );
  return c;
};

migrate((app) => {
  app.save(withTs(new Collection({
    name: "contact_links",
    type: "base",
    listRule: AUTHED,
    viewRule: AUTHED,
    createRule: AUTHED,
    updateRule: AUTHED,
    deleteRule: AUTHED,
    fields: [
      { name: "participant_code", type: "text", required: true },
      { name: "phone", type: "text", required: true },
      { name: "note", type: "text", required: false },
      {
        name: "updated_by", type: "relation",
        collectionId: "_pb_users_auth_",
        required: false, cascadeDelete: false, maxSelect: 1,
      },
    ],
    indexes: [
      'CREATE UNIQUE INDEX idx_contact_links_code ON contact_links (participant_code)',
    ],
  })));
}, (app) => {
  const c = app.findCollectionByNameOrId("contact_links");
  if (c) app.delete(c);
});
