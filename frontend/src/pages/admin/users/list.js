import dayjs from "dayjs";
import { Avatar } from "@components/common/Avatar.js";
import { createDataTable } from "@components/DataTable.js";
import { FormComponents } from "@components/FormComponents.js";
import { createLoadingState } from "@components/LoadingState.js";
import { adminUserService } from "@services/adminUserService.js";
import { handleApiError } from "@services/apiClient.js";
import { phoneUtils } from "@utils/forms/phoneFormat.js";
import { escapeHtml } from "@utils/utils.js";

export const userListMethods = {
  async loadUsers() {
    try {
      $("#usersTable").html(
        createLoadingState({ message: "Loading users..." })
      );

      const users = await adminUserService.list();

      this.allUsers = users.map((user) => ({
        ...user,
        userId: user.userId,
        status: user.status || "active",
      }));
      this.filteredUsers = this.allUsers;

      this.renderStats();
      this.renderDataTable();
    } catch (error) {
      console.error("Failed to load users:", error);
      handleApiError(error, "Failed to load users");
    }
  },

  renderStats() {
    const totalUsers = this.allUsers.length;
    const activeUsers = this.allUsers.filter(
      (u) => u.status === "active"
    ).length;
    const adminUsers = this.allUsers.filter((u) => u.role === "admin").length;
    const newThisMonth = this.allUsers.filter((u) =>
      dayjs(u.createdAt).isAfter(dayjs().subtract(30, "day"))
    ).length;

    const stats = [
      {
        title: "Total Users",
        value: totalUsers,
        icon: "fa-users",
        bgColor: "bg-blue-500",
        subtitle: `${activeUsers} active`,
      },
      {
        title: "Admin Users",
        value: adminUsers,
        icon: "fa-user-shield",
        bgColor: "bg-purple-500",
        subtitle: `${totalUsers - adminUsers} regular`,
      },
      {
        title: "New This Month",
        value: newThisMonth,
        icon: "fa-user-plus",
        bgColor: "bg-green-500",
        subtitle: dayjs().format("MMMM YYYY"),
      },
      {
        title: "Active Now",
        value: activeUsers,
        icon: "fa-circle",
        bgColor: "bg-indigo-500",
        subtitle: `${totalUsers - activeUsers} suspended`,
      },
    ];

    const statsHTML = stats
      .map((stat) =>
        FormComponents.statCard({
          ...stat,
          trend: null,
        })
      )
      .join("");

    $("#userStats").html(statsHTML);
  },

  renderDataTable() {
    const container = document.getElementById("usersTable");
    if (!container) {return;}

    this.dataTable = createDataTable("usersTable", {
      data: this.allUsers,
      tableId: "adminUsersTable",
      columnFilters: [
        {
          column: "role",
          label: "Role",
          options: [
            { value: "user", label: "Users" },
            { value: "admin", label: "Admins" },
          ],
        },
        {
          column: "status",
          label: "Status",
          options: [
            { value: "active", label: "Active" },
            { value: "inactive", label: "Inactive" },
            { value: "suspended", label: "Suspended" },
          ],
        },
      ],
      columns: [
        {
          key: "profileImage",
          label: "User",
          sortable: false,
          render: (user) => `
            <div class="flex items-center">
              <div class="mr-3">
                ${Avatar.render({
            src: user.profileImage,
            name: user.name || "User",
            size: "sm",
            editable: false,
          })}
              </div>
              <div class="text-left">
                <p class="font-medium text-gray-900">${escapeHtml(user.title ? `${user.title} ` : "")}${escapeHtml(user.name)}</p>
                <p class="text-xs text-gray-500">@${escapeHtml(user.username)} <span class="text-gray-400">(ID: #${escapeHtml(user.userId)})</span></p>
              </div>
            </div>
          `,
        },
        {
          key: "email",
          label: "Email",
          type: "email",
        },
        {
          key: "phone",
          label: "Phone",
          render: (user) => user.phone ? phoneUtils.formatHKPhone(user.phone) : "-",
        },
        {
          key: "role",
          label: "Role",
          type: "badge",
          badgeColors: {
            admin: "purple",
            user: "blue",
          },
        },
        {
          key: "status",
          label: "Status",
          type: "badge",
          badgeColors: {
            active: "green",
            inactive: "gray",
            suspended: "red",
          },
        },
        {
          key: "createdAt",
          label: "Joined",
          type: "date",
          format: "MMM D, YYYY",
        },
      ],

      sortable: true,
      filterable: true,
      paginate: true,
      pageSize: 20,
      defaultSort: { column: "userId", direction: "asc" },
      onRowClick: (user) => {
        this.viewUser(user.userId);
      },
      rowActions: (user) => [
        `
        <div class="flex items-center gap-2">
          <button
            class="user-action-btn px-3 py-2 rounded-lg text-white bg-blue-500 hover:bg-blue-600 transition-colors cursor-pointer"
            data-action="view"
            data-user-id="${user.userId}"
            title="View Details"
            type="button"
          >
            <i class="fas fa-eye pointer-events-none"></i>
          </button>
          <button
            class="user-action-btn px-3 py-2 rounded-lg text-white bg-yellow-500 hover:bg-yellow-600 transition-colors cursor-pointer"
            data-action="edit"
            data-user-id="${user.userId}"
            title="Edit User"
            type="button"
          >
            <i class="fas fa-edit pointer-events-none"></i>
          </button>
          ${user.role !== "admin"
          ? `<button
                  class="user-action-btn px-3 py-2 rounded-lg text-white ${user.status === "active"
            ? "bg-orange-500 hover:bg-orange-600"
            : "bg-green-500 hover:bg-green-600"
          } transition-colors cursor-pointer"
                  data-action="toggle-status"
                  data-user-id="${user.userId}"
                  title="${user.status === "active" ? "Suspend" : "Activate"}"
                  type="button"
                >
                  <i class="fas ${user.status === "active" ? "fa-ban" : "fa-check"
          } pointer-events-none"></i>
                </button>`
          : ""
        }
          ${user.role !== "admin"
          ? `<button
                  class="user-action-btn px-3 py-2 rounded-lg text-white bg-red-500 hover:bg-red-600 transition-colors cursor-pointer"
                  data-action="delete"
                  data-user-id="${user.userId}"
                  title="Delete User"
                  type="button"
                >
                  <i class="fas fa-trash pointer-events-none"></i>
                </button>`
          : ""
        }
        </div>
      `,
      ],
      emptyState: {
        icon: "fa-users",
        title: "No users found",
        message: "Try adjusting your search or filters",
      },
    });

    window.UsersPage = this;
  },

  attachEventListeners() {
    // Use event delegation to handle dynamically rendered buttons
    $(document).off("click", "#importUsers").on("click", "#importUsers", () => this.importUsers());
    $(document).off("click", "#exportUsers").on("click", "#exportUsers", () => this.exportUsers());
    $(document).off("click", "#addUser, #createUserBtn").on("click", "#addUser, #createUserBtn", () => this.addUser());

    $(document)
      .off("click", ".user-action-btn, .user-action-btn *")
      .on("click", ".user-action-btn, .user-action-btn *", (e) => {
        e.preventDefault();
        e.stopPropagation();

        const $target = $(e.target);
        const $btn = $target.hasClass("user-action-btn")
          ? $target
          : $target.closest(".user-action-btn");

        if (!$btn.length) {
          console.error("Button not found");
          return;
        }

        const action = $btn.data("action");
        const userId = $btn.data("user-id");

        if (!action || !userId) {
          console.error("Missing action or user ID", { action, userId });
          return;
        }

        switch (action) {
          case "view":
            this.viewUser(userId);
            break;
          case "edit":
            this.editUser(userId);
            break;
          case "toggle-status":
            this.toggleUserStatus(userId);
            break;
          case "delete":
            this.deleteUser(userId);
            break;
          default:
            console.error("Unknown action:", action);
        }
      });
  },
};
