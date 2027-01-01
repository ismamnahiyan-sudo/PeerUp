
/* =========================================
   1. CONFIGURATION AND GLOBAL VARIABLES
========================================= */

const KEY = "peerup-v1";

const $ = id => document.getElementById(id);

let db;
let view = "home";
let query = "";


/* =========================================
   2. HELPER FUNCTIONS
========================================= */

// Generate unique IDs
function newId() {
    return Date.now().toString(36) +
        Math.random().toString(36).slice(2, 6);
}

// Escape HTML to prevent injected markup
function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => {
        return "&#" + char.charCodeAt(0) + ";";
    });
}

// Hash passwords
async function hash(password) {
    const data = new TextEncoder().encode("peerup:" + password);
    const result = await crypto.subtle.digest("SHA-256", data);

    return [...new Uint8Array(result)]
        .map(byte => byte.toString(16).padStart(2, "0"))
        .join("");
}

// Save application data
function save() {
    try {
        localStorage.setItem(KEY, JSON.stringify(db));
    } catch (error) {
        message("Unable to save changes.");
    }
}

// Display messages
function message(text) {
    $("msg").textContent = text;
}

// Get current user
function currentUser() {
    return db.users.find(user => user.id === db.session);
}

// Check admin login
function isAdmin() {
    return db.session === "admin";
}

// Get names safely
function userName(id) {
    return esc(db.users.find(user => user.id === id)?.name || "Removed user");
}

function skillName(id) {
    return esc(db.skills.find(skill => skill.id === id)?.name || "Removed skill");
}

function categoryName(id) {
    return esc(db.cats.find(cat => cat.id === id)?.name || "Uncategorised");
}

// Calculate user rating
function rating(userId) {
    const reviews = db.reviews.filter(r => r.to === userId);

    if (!reviews.length) return "No ratings yet";

    const average = reviews.reduce((sum, r) => sum + r.score, 0)
        / reviews.length;

    return average.toFixed(1) + " ★ (" + reviews.length + ")";
}

// Reusable HTML helpers
function button(action, label, id = "", css = "") {
    return `<button class="${css}"
        data-a="${action}" data-id="${id}">${label}</button>`;
}

function row(content, actions = "") {
    return `<div class="row">
        <div>${content}</div>
        ${actions}
    </div>`;
}

function list(items, emptyMessage) {
    return items.length
        ? items.join("")
        : `<p><small>${emptyMessage}</small></p>`;
}

function options(items) {
    return items.map(item => [item.id, item.name]);
}


/* =========================================
   3. INITIALIZE DATABASE
========================================= */

async function init() {
    try {
        db = JSON.parse(localStorage.getItem(KEY));
    } catch (error) {
        db = null;
    }

    // Create default database if none exists
    if (!db) {
        const password = await hash("student123");

        db = {
            session: null,
            admin: await hash("admin123"),

            users: [
                {
                    id: "u1",
                    name: "Nadia Karim",
                    email: "nadia@peerup.edu",
                    pass: password,
                    dept: "CSE",
                    phone: ""
                },
                {
                    id: "u2",
                    name: "Rafi Hasan",
                    email: "rafi@peerup.edu",
                    pass: password,
                    dept: "BBA",
                    phone: ""
                }
            ],

            cats: [
                { id: "c1", name: "Programming" },
                { id: "c2", name: "Design" },
                { id: "c3", name: "Language" }
            ],

            skills: [
                {
                    id: "s1",
                    user: "u1",
                    cat: "c1",
                    name: "Python basics",
                    type: "offer",
                    desc: "Loops, functions and small projects"
                },
                {
                    id: "s2",
                    user: "u2",
                    cat: "c2",
                    name: "Poster design",
                    type: "offer",
                    desc: "Layout and colour in Canva"
                },
                {
                    id: "s3",
                    user: "u2",
                    cat: "c1",
                    name: "Python",
                    type: "want",
                    desc: ""
                }
            ],

            reqs: [],
            reviews: [],
            reports: []
        };

        save();
    }

    render();
}


/* =========================================
   4. SKILL MANAGEMENT
========================================= */

// Display individual skill
function skillRow(skill) {
    const own = skill.user === db.session;

    const tag = `
        <span class="tag ${skill.type === "want" ? "want" : ""}">
            ${skill.type === "want" ? "Wants" : "Offers"}
            ${esc(skill.name)}
        </span>
    `;

    let actions = "";

    if (own || isAdmin()) {
        actions =
            button("editSkill", "Edit", skill.id) +
            button("delSkill", "Delete", skill.id);
    } else if (skill.type === "offer") {
        actions =
            button("ask", "Request exchange", skill.id, "p") +
            button("report", "Report", skill.user);
    }

    return row(`
        ${tag}
        <small>${categoryName(skill.cat)}</small><br>
        ${userName(skill.user)}
        <small>${rating(skill.user)}</small><br>
        <small>${esc(skill.desc)}</small>
    `, actions);
}

// Search skills
function searchResults() {
    const text = query.toLowerCase();

    const matches = db.skills.filter(skill => {
        const details =
            skill.name + " " +
            userName(skill.user) + " " +
            categoryName(skill.cat);

        return details.toLowerCase().includes(text);
    });

    return list(
        matches.map(skillRow),
        "No matches found."
    );
}

// Add or edit skill
function editSkill(id) {
    const skill = db.skills.find(s => s.id === id) || {};

    const fields = [];

    if (isAdmin() && !skill.id) {
        fields.push([
            "user", "Student", "select", "", options(db.users)
        ]);
    }

    fields.push(
        ["name", "Skill name", "text", skill.name],
        ["type", "Skill type", "select", skill.type, [
            ["offer", "Can teach this"],
            ["want", "Want to learn this"]
        ]],
        ["cat", "Category", "select", skill.cat, options(db.cats)],
        ["desc", "Description", "text", skill.desc]
    );

    openForm(
        skill.id ? "Edit skill" : "Add skill",
        fields,
        data => {
            if (skill.id) {
                Object.assign(skill, data);
            } else {
                db.skills.push({
                    id: newId(),
                    user: db.session,
                    ...data
                });
            }
        }
    );
}


/* =========================================
   5. REQUEST MANAGEMENT
========================================= */

// Display exchange requests
function requestRow(request) {
    const user = db.session;

    const other = request.from === user
        ? request.to
        : request.from;

    let actions = "";

    if (isAdmin()) {
        actions = button("delReq", "Delete", request.id);
    } else if (request.status === "Pending") {
        if (request.to === user) {
            actions =
                button("accept", "Accept", request.id, "p") +
                button("decline", "Decline", request.id);
        } else {
            actions = button("delReq", "Cancel request", request.id);
        }
    } else if (request.status === "Accepted") {
        actions = button("done", "Mark completed", request.id, "p");
    } else if (
        request.status === "Completed" &&
        !db.reviews.some(r => r.req === request.id && r.from === user)
    ) {
        actions = button("review", "Write review", request.id, "p");
    }

    let contact = "";

    if (!isAdmin() && request.status === "Accepted") {
        const person = db.users.find(u => u.id === other);

        if (person) {
            contact = `<br><small>
                Contact: ${esc(person.email)}
                ${esc(person.phone)}
            </small>`;
        }
    }

    return row(`
        <b>${userName(request.from)}</b> asks
        <b>${userName(request.to)}</b> for
        ${skillName(request.want)}, offering
        ${skillName(request.give)}
        <br>
        <small>${request.status}, sent ${request.date}</small>
        ${contact}
    `, actions);
}

// Send exchange request
function requestSkill(id) {
    if (!db.session) {
        login();
        return;
    }

    const skill = db.skills.find(s => s.id === id);

    if (!skill || skill.user === db.session) return;

    const mySkills = db.skills.filter(s =>
        s.user === db.session && s.type === "offer"
    );

    if (!mySkills.length) {
        view = "skills";
        message("Add a skill you can teach first.");
        render();
        return;
    }

    openForm(
        "Request " + esc(skill.name),
        [[
            "give",
            "Skill you offer in return",
            "select",
            "",
            options(mySkills)
        ]],
        data => {
            const existing = db.reqs.some(r =>
                r.from === db.session &&
                r.want === id &&
                ["Pending", "Accepted"].includes(r.status)
            );

            if (existing) {
                return "You already have an open request.";
            }

            db.reqs.push({
                id: newId(),
                from: db.session,
                to: skill.user,
                want: id,
                give: data.give,
                status: "Pending",
                date: new Date().toLocaleDateString("en-GB")
            });

            view = "reqs";
        },
        "Send request"
    );
}


/* =========================================
   6. AUTHENTICATION
========================================= */

// Login
function login() {
    openForm(
        "Log in",
        [
            ["email", "Email", "email"],
            ["pass", "Password", "password"]
        ],
        async data => {
            const email = data.email.trim().toLowerCase();
            const password = await hash(data.pass);

            if (
                email === "admin@peerup.edu" &&
                password === db.admin
            ) {
                db.session = "admin";
                view = "admin";
                return;
            }

            const user = db.users.find(u =>
                u.email === email && u.pass === password
            );

            if (!user) return "Incorrect email or password.";

            db.session = user.id;
            view = "dash";
        },
        "Log in"
    );
}

// Register or edit student
function editUser(id) {
    const user = db.users.find(u => u.id === id) || {};

    const fields = [
        ["name", "Full name", "text", user.name],
        ["email", "Email", "email", user.email],
        ["dept", "Department", "text", user.dept],
        ["phone", "Phone", "tel", user.phone],
        [
            "pass",
            user.id
                ? "New password (blank keeps current)"
                : "Password",
            "password"
        ]
    ];

    openForm(
        user.id ? "Edit profile" : "New student account",
        fields,
        async data => {
            data.email = data.email.trim().toLowerCase();

            const duplicate = db.users.some(u =>
                u.email === data.email && u.id !== user.id
            );

            if (
                data.email === "admin@peerup.edu" ||
                duplicate
            ) {
                return "This email is already registered.";
            }

            if (data.pass) {
                data.pass = await hash(data.pass);
            } else {
                delete data.pass;
            }

            if (user.id) {
                Object.assign(user, data);
            } else {
                data.id = newId();
                db.users.push(data);

                if (!db.session) {
                    db.session = data.id;
                    view = "dash";
                }
            }
        }
    );
}

// Logout
function logout() {
    db.session = null;
    view = "home";
}


/* =========================================
   7. REVIEW AND REPORT MANAGEMENT
========================================= */

// Write a review
function writeReview(id) {
    const request = db.reqs.find(r => r.id === id);

    if (!request || request.status !== "Completed") return;

    openForm(
        "Write review",
        [
            ["score", "Rating", "select", "5", [
                ["5", "5 stars"],
                ["4", "4 stars"],
                ["3", "3 stars"],
                ["2", "2 stars"],
                ["1", "1 star"]
            ]],
            ["text", "Comment"]
        ],
        data => {
            db.reviews.push({
                id: newId(),
                req: id,
                from: db.session,
                to: request.from === db.session
                    ? request.to
                    : request.from,
                score: Number(data.score),
                text: data.text
            });
        },
        "Post review"
    );
}

// Report a student
function reportUser(id) {
    if (!db.session) {
        login();
        return;
    }

    openForm(
        "Report student",
        [["text", "What happened?"]],
        data => {
            db.reports.push({
                id: newId(),
                from: db.session,
                to: id,
                text: data.text
            });
        },
        "Send report"
    );
}


/* =========================================
   8. CATEGORY MANAGEMENT
========================================= */

function editCategory(id) {
    const category = db.cats.find(c => c.id === id);

    openForm(
        category ? "Edit category" : "Add category",
        [["name", "Category name", "text", category?.name]],
        data => {
            if (category) {
                category.name = data.name;
            } else {
                db.cats.push({
                    id: newId(),
                    name: data.name
                });
            }
        }
    );
}


/* =========================================
   9. REUSABLE FORM HANDLER
========================================= */

function openForm(title, fields, callback, submitText = "Save") {
    const form = $("f");

    form.innerHTML = `
        <h2>${title}</h2>

        ${fields.map(([name, label, type = "text", value = "", choices]) => {

            const required = !["phone", "desc"].includes(name) &&
                !(type === "password" && label.includes("blank"));

            if (type === "select") {
                return `
                    <label>${label}
                        <select name="${name}" required>
                            ${choices.map(([id, text]) => `
                                <option value="${esc(id)}"
                                    ${id === value ? "selected" : ""}>
                                    ${esc(text)}
                                </option>
                            `).join("")}
                        </select>
                    </label>
                `;
            }

            return `
                <label>${label}
                    <input
                        name="${name}"
                        type="${type}"
                        value="${esc(value)}"
                        ${required ? "required" : ""}
                        ${type === "password" ? 'minlength="6"' : ""}
                    >
                </label>
            `;
        }).join("")}

        <p id="err" role="alert"></p>

        <button class="p" type="submit">${submitText}</button>
        <button type="button" data-a="close">Close</button>
    `;

    form.onsubmit = async event => {
        event.preventDefault();

        const data = Object.fromEntries(new FormData(form));
        const error = await callback(data);

        if (error) {
            $("err").textContent = error;
            return;
        }

        save();
        $("dlg").close();
        render();
    };

    $("dlg").showModal();
}


/* =========================================
   10. DASHBOARD STATISTICS
========================================= */

function statistics(items) {
    return `
        <div class="stats">
            ${items.map(([number, label]) => `
                <div>
                    <b>${number}</b>
                    ${label}
                </div>
            `).join("")}
        </div>
    `;
}

function studentDashboard() {
    const id = db.session;

    const requests = db.reqs.filter(r =>
        r.from === id || r.to === id
    );

    const myRating = rating(id);

    return `
        <h2>Hello, ${userName(id)}</h2>

        ${statistics([
            [db.skills.filter(s => s.user === id).length, "my skills"],
            [requests.filter(r => r.status === "Pending").length, "pending"],
            [requests.filter(r => r.status === "Completed").length, "completed"],
            [myRating === "No ratings yet" ? "–" : myRating.split(" ")[0], "rating"]
        ])}

        <h2>Reviews about me</h2>

        ${list(
            db.reviews.filter(r => r.to === id).map(r =>
                row(`
                    ${"★".repeat(r.score)}
                    ${esc(r.text)}
                    <br><small>${userName(r.from)}</small>
                `)
            ),
            "Complete an exchange to receive your first review."
        )}
    `;
}


/* =========================================
   11. PAGE CONTENT
========================================= */

const pages = {

    home: () => `
        <h1>Teach what you know. Learn what you don't.</h1>
        <p>Swap skills with students on your campus. No money changes hands.</p>

        ${db.session ? "" : button("register", "Create account", "", "p")}

        <h2>Skills on offer</h2>

        ${list(
            db.skills.filter(s => s.type === "offer").map(skillRow),
            "No skills offered yet."
        )}
    `,

    dash: studentDashboard,

    skills: () => `
        <h2>My skills</h2>

        ${button("addSkill", "Add skill", "", "p")}

        ${list(
            db.skills.filter(s => s.user === db.session).map(skillRow),
            "Add a skill you can teach or want to learn."
        )}
    `,

    find: () => `
        <h2>Find skills and students</h2>

        <input
            id="q"
            placeholder="Search by skill, name or category"
            value="${esc(query)}"
        >

        <div id="res">${searchResults()}</div>
    `,

    reqs: () => `
        <h2>Requests and history</h2>

        ${list(
            db.reqs
                .filter(r => r.from === db.session || r.to === db.session)
                .slice()
                .reverse()
                .map(requestRow),
            "No requests yet. Find a skill to start."
        )}
    `,

    profile: () => {
        const user = currentUser();

        return `
            <h2>My profile</h2>

            ${row(`
                <b>${esc(user.name)}</b><br>
                ${esc(user.email)}<br>
                ${esc(user.dept)} ${esc(user.phone)}
            `, button("editUser", "Edit profile", user.id, "p"))}
        `;
    },

    admin: () => `
        <h2>Dashboard overview</h2>

        ${statistics([
            [db.users.length, "students"],
            [db.skills.length, "skills"],
            [db.reqs.length, "exchanges"],
            [db.reports.length, "reports"]
        ])}
    `,

    users: () => `
        <h2>Students</h2>

        ${button("register", "Add student", "", "p")}

        ${list(
            db.users.map(user => row(`
                <b>${esc(user.name)}</b>
                <small>${esc(user.email)}, ${esc(user.dept)}</small>
            `, button("editUser", "Edit", user.id) +
               button("delUser", "Remove", user.id))),
            "No students."
        )}
    `,

    askills: () => `
        <h2>Skill listings</h2>

        ${button("addSkill", "Add skill", "", "p")}

        ${list(db.skills.map(skillRow), "No skills.")}

        <h2>Categories</h2>

        ${button("editCat", "Add category")}

        ${db.cats.map(cat => row(
            esc(cat.name),
            button("editCat", "Edit", cat.id) +
            button("delCat", "Delete", cat.id)
        )).join("")}
    `,

    areqs: () => `
        <h2>Exchanges and requests</h2>

        ${list(db.reqs.map(requestRow), "No exchanges yet.")}
    `,

    mod: () => `
        <h2>Reports</h2>

        ${list(
            db.reports.map(report => row(`
                ${userName(report.from)} reported
                <b>${userName(report.to)}</b><br>
                ${esc(report.text)}
            `, button("delReport", "Resolve", report.id))),
            "No open reports."
        )}

        <h2>Reviews</h2>

        ${list(
            db.reviews.map(review => row(`
                ${userName(review.from)} to
                ${userName(review.to)}:
                ${review.score} ★<br>
                ${esc(review.text)}
            `, button("delReview", "Delete", review.id))),
            "No reviews."
        )}
    `
};


/* =========================================
   12. NAVIGATION AND PAGE RENDERING
========================================= */

function render() {
    let menu;

    if (!db.session) {
        menu = [
            ["home", "Home"],
            ["login", "Log in"]
        ];
    } else if (isAdmin()) {
        menu = [
            ["admin", "Dashboard"],
            ["users", "Users"],
            ["askills", "Skills"],
            ["areqs", "Exchanges"],
            ["mod", "Reports"],
            ["logout", "Log out"]
        ];
    } else {
        menu = [
            ["home", "Home"],
            ["dash", "Dashboard"],
            ["find", "Find"],
            ["skills", "My skills"],
            ["reqs", "Requests"],
            ["profile", "Profile"],
            ["logout", "Log out"]
        ];
    }

    $("nav").innerHTML =
        "<b>PeerUp</b>" +
        menu.map(([id, label]) =>
            button(
                pages[id] ? "go" : id,
                label,
                id,
                view === id ? "on" : ""
            )
        ).join("");

    $("app").innerHTML = pages[view]();
}


/* =========================================
   13. DELETE FUNCTIONS
========================================= */

function removeItem(collection, id) {
    db[collection] = db[collection].filter(item => item.id !== id);
}

function deleteUser(id) {
    removeItem("users", id);

    db.skills = db.skills.filter(s => s.user !== id);

    db.reqs = db.reqs.filter(r =>
        r.from !== id && r.to !== id
    );

    db.reviews = db.reviews.filter(r =>
        r.from !== id && r.to !== id
    );

    db.reports = db.reports.filter(r =>
        r.from !== id && r.to !== id
    );
}


/* =========================================
   14. BUTTON ACTIONS
========================================= */

const actions = {

    go: id => {
        view = id;
    },

    close: () => {
        $("dlg").close();
    },

    login,

    logout,

    register: () => editUser(),

    editUser,

    addSkill: () => editSkill(),

    editSkill,

    ask: requestSkill,

    accept: id => {
        db.reqs.find(r => r.id === id).status = "Accepted";
    },

    decline: id => {
        db.reqs.find(r => r.id === id).status = "Declined";
    },

    done: id => {
        db.reqs.find(r => r.id === id).status = "Completed";
    },

    review: writeReview,

    report: reportUser,

    editCat: editCategory,

    delSkill: id => removeItem("skills", id),

    delCat: id => removeItem("cats", id),

    delReq: id => removeItem("reqs", id),

    delReview: id => removeItem("reviews", id),

    delReport: id => removeItem("reports", id),

    delUser: deleteUser
};


/* =========================================
   15. EVENT LISTENERS
========================================= */

// Handle all buttons using one click listener
document.addEventListener("click", event => {
    const buttonElement = event.target.closest("[data-a]");

    if (!buttonElement) return;

    const action = buttonElement.dataset.a;
    const id = buttonElement.dataset.id;

    if (!actions[action]) return;

    // Ask for confirmation before deletion
    if (action.startsWith("del") && !buttonElement.dataset.sure) {
        buttonElement.dataset.sure = "1";
        buttonElement.textContent = "Click again to confirm";
        return;
    }

    message("");

    actions[action](id);

    if (action !== "close") {
        save();
        render();
    }
});

// Handle search without refreshing the page
document.addEventListener("input", event => {
    if (event.target.id === "q") {
        query = event.target.value;
        $("res").innerHTML = searchResults();
    }
});


/* =========================================
   16. START APPLICATION
========================================= */

init();
