/*
 * Who can do what.
 *
 * Owner: everything, always.
 * Staff: only what is needed at the counter, unless the owner switches more on
 *        for that particular person (Settings -> Staff accounts -> Permissions).
 *
 * Settings, staff accounts, automation and backups are owner-only and can't be given away.
 */
const PERMISSIONS = {
  billing:           { label: "Make bills",                                   group: "Counter",  staffDefault: true },
  "products.view":   { label: "Look up products, prices and stock",           group: "Counter",  staffDefault: true },
  "customers.add":   { label: "Add new customers",                            group: "Counter",  staffDefault: true },
  discount:          { label: "Give discounts and change prices on a bill",   group: "Counter",  staffDefault: false },
  "udhaar.give":     { label: "Make udhaar (credit) bills",                   group: "Counter",  staffDefault: false },
  "sales.all":       { label: "See all bills (not just their own today)",     group: "Sales",    staffDefault: false },
  "sales.void":      { label: "Cancel bills",                                 group: "Sales",    staffDefault: false },
  khata:             { label: "See udhaar balances and record payments",      group: "Money",    staffDefault: false },
  "products.manage": { label: "Add, edit and remove products, print labels",  group: "Stock",    staffDefault: false },
  "stock.adjust":    { label: "Correct stock counts",                         group: "Stock",    staffDefault: false },
  purchases:         { label: "Stock in, purchase orders and suppliers",      group: "Stock",    staffDefault: false },
  expenses:          { label: "Expenses",                                     group: "Money",    staffDefault: false },
  reports:           { label: "Dashboard figures, reports and insights",      group: "Money",    staffDefault: false },
};

const ALL = Object.keys(PERMISSIONS);
const STAFF_DEFAULTS = ALL.filter((p) => PERMISSIONS[p].staffDefault);

// a staff member's permissions = owner's choices if saved, otherwise the defaults
function permissionsOf(user) {
  if (!user) return [];
  if (user.role === "owner") return ALL;
  let saved = user.permissions;
  if (typeof saved === "string") {
    try { saved = JSON.parse(saved); } catch { saved = null; }
  }
  return Array.isArray(saved) ? saved.filter((p) => PERMISSIONS[p]) : STAFF_DEFAULTS;
}

const can = (user, permission) => user?.role === "owner" || permissionsOf(user).includes(permission);

// cost price shows margins, so only people who handle buying or the books see it
const canSeeCost = (user) => can(user, "products.manage") || can(user, "purchases") || can(user, "reports");

module.exports = { PERMISSIONS, ALL, STAFF_DEFAULTS, permissionsOf, can, canSeeCost };
