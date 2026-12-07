import dayjs from "dayjs";
import $ from "jquery";
import Swal from "sweetalert2";
import { Avatar } from "@components/common/Avatar.js";
import { FormComponents } from "@components/FormComponents.js";
import { initImageUpload, getImageDataURL } from "@components/ImageUpload.js";
import { Toast } from "@components/Toast.js";
import { adminUserService } from "@services/adminUserService.js";
import { handleApiError } from "@services/apiClient.js";
import { bookingService } from "@services/bookingService.js";
import { userService } from "@services/userService.js";
import { SwalColors } from "@utils/colors.js";
import { phoneUtils } from "@utils/forms/phoneFormat.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml } from "@utils/utils.js";
import { scrollbarUtils } from "@utils/ui/scrollbar.js";

const profileModals = new WeakMap();
let modalSequence = 0;

function mountProfileModal(owner, kind, html) {
  const states = profileModals.get(owner) || new Map();
  profileModals.set(owner, states);
  const root = $(html).appendTo("body");
  const scrollbar = scrollbarUtils.initModal(root.find(".overflow-y-auto")[0]);
  const keyEvent = `keydown.profileModal${++modalSequence}`;
  const state = { root, closing: false, saving: false };
  state.isCurrent = () => states.get(kind) === state && !state.closing && root[0].isConnected;
  state.close = () => {
    if (state.closing) {return;}
    state.closing = true;
    state.imageCleanup?.();
    $(document).off(keyEvent);
    root.fadeOut(200, () => {
      scrollbarUtils.destroy(scrollbar);
      root.remove();
      if (states.get(kind) === state) {states.delete(kind);}
    });
  };
  states.set(kind, state);
  $(document).on(keyEvent, (event) => {
    if (event.key === "Escape") {state.close();}
  });
  return state;
}

async function submitProfileModal(state, button, validate, save) {
  if (!state.isCurrent() || state.saving) {return;}
  state.saving = true;
  button.prop("disabled", true);
  try {
    const values = await validate();
    if (!values || !state.isCurrent()) {return;}
    await save(values);
    if (state.isCurrent()) {state.close();}
  } finally {
    state.saving = false;
    if (state.isCurrent()) {button.prop("disabled", false);}
  }
}

export const userProfileMethods = {
  async viewUser(userId) {
    const user = this.allUsers.find((u) => String(u.userId) === String(userId));
    if (!user) {
      console.error(
        "User not found:",
        userId,
        "Available users:",
        this.allUsers.map((u) => u.userId)
      );
      notify.error("User not found");
      return;
    }
    const allBookings = await bookingService.getAll();
    const bookings = allBookings.filter(b => b.userId === user.userId);
    const totalSpent = bookings.reduce((sum, b) => sum + (parseFloat(b.amount) || 0), 0);

    await Swal.fire({
      html: `
        <div class="text-left space-y-4">
          <div class="flex items-center gap-3 pb-4 border-b border-gray-200">
            ${Avatar.render({
        src: user.profileImage || null,
        name: user.name || "User",
        size: "lg",
        editable: false,
      })}
            <div>
              <h3 class="text-lg font-bold text-gray-900">${escapeHtml(user.title ? `${user.title} ` : "")
        }${escapeHtml(user.name)}</h3>
              <p class="text-sm text-gray-500">@${escapeHtml(user.username)} (ID: #${escapeHtml(user.userId)
        })</p>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-4">
            <div class="bg-blue-50 p-4 rounded-lg">
              <p class="text-xs text-blue-600 font-semibold uppercase">Email</p>
              <p class="text-sm text-gray-900 mt-1">${escapeHtml(user.email)}</p>
            </div>
            <div class="bg-teal-50 p-4 rounded-lg">
              <p class="text-xs text-teal-600 font-semibold uppercase">Phone</p>
              <p class="text-sm text-gray-900 mt-1">${user.phone
          ? phoneUtils.formatHKPhone(user.phone)
          : "Not provided"
        }</p>
            </div>
            <div class="bg-purple-50 p-4 rounded-lg">
              <p class="text-xs text-purple-600 font-semibold uppercase">Role</p>
              <p class="text-sm text-gray-900 mt-1 capitalize">${user.role}</p>
            </div>
            <div class="bg-green-50 p-4 rounded-lg">
              <p class="text-xs text-green-600 font-semibold uppercase">Status</p>
              <p class="text-sm text-gray-900 mt-1 capitalize">${user.status
        }</p>
            </div>
            <div class="bg-orange-50 p-4 rounded-lg">
              <p class="text-xs text-orange-600 font-semibold uppercase">Gender</p>
              <p class="text-sm text-gray-900 mt-1 capitalize">${user.gender === "prefer_not_to_say"
          ? "Not specified"
          : user.gender
        }</p>
            </div>
            <div class="bg-yellow-50 p-4 rounded-lg">
              <p class="text-xs text-yellow-600 font-semibold uppercase">Username</p>
              <p class="text-sm text-gray-900 mt-1 font-mono">@${user.username
        }</p>
            </div>
          </div>

          <div class="border-t border-gray-200 pt-4">
            <div class="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p class="text-gray-600">Birthday</p>
                <p class="font-semibold text-gray-900">${dayjs(
          user.birthday
        ).format("MMMM D, YYYY")} (${dayjs().diff(
          dayjs(user.birthday),
          "year"
        )} years old)</p>
              </div>
              <div>
                <p class="text-gray-600">Member Since</p>
                <p class="font-semibold text-gray-900">${dayjs(
          user.createdAt
        ).format("MMMM D, YYYY")} (${dayjs(
          user.createdAt
        ).fromNow()})</p>
              </div>
            </div>
          </div>

          <div class="border-t border-gray-200 pt-4">
            <h4 class="font-semibold text-gray-900 mb-3">Booking Statistics</h4>
            <div class="grid grid-cols-3 gap-4">
              <div class="bg-indigo-50 p-3 rounded-lg text-center">
                <p class="text-2xl font-bold text-indigo-600">${bookings.length
        }</p>
                <p class="text-xs text-gray-600">Total Bookings</p>
              </div>
              <div class="bg-green-50 p-3 rounded-lg text-center">
                <p class="text-2xl font-bold text-green-600">$${totalSpent.toFixed(2)}</p>
                <p class="text-xs text-gray-600">Total Spent</p>
              </div>
              <div class="bg-yellow-50 p-3 rounded-lg text-center">
                <p class="text-2xl font-bold text-yellow-600">${bookings.filter((b) => b.status === "confirmed").length
        }</p>
                <p class="text-xs text-gray-600">Confirmed</p>
              </div>
            </div>
          </div>
        </div>
      `,
      width: 600,
      confirmButtonText: "Close",
      confirmButtonColor: SwalColors.primary,
    });
  },

  async editUser(userId) {
    const user = this.allUsers.find((u) => String(u.userId) === String(userId));
    if (!user) {
      Toast.error("The requested user could not be found", "User Not Found");
      return;
    }

    this.showEditUserModal(user);
  },

  showEditUserModal(user) {
    const modalHTML = `
      <div id="editUserModal" class="fixed inset-0 z-50 overflow-hidden flex items-center justify-center bg-black bg-opacity-50 p-4">
        <div class="bg-white rounded-lg shadow-xl w-full max-w-md max-h-[95vh] flex flex-col">
          ${this.generateEditUserTitle(user)}

          <div class="flex-1 overflow-y-auto">
            ${this.generateEditUserFormHTML(user)}
          </div>

          <div class="border-t border-gray-200 px-4 py-3 flex justify-end gap-3 bg-gray-50">
            <button
              type="button"
              id="cancelEditUser"
              class="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <i class="fas fa-times mr-2"></i>Cancel
            </button>
            <button
              type="button"
              id="saveEditUser"
              class="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
            >
              <i class="fas fa-save mr-2"></i>Save Changes
            </button>
          </div>
        </div>
      </div>
    `;

    const state = mountProfileModal(this, "edit", modalHTML);
    const $modal = state.root;

    $modal.find("#cancelEditUser, #closeEditUserModal").add($modal).on(
      "click",
      (e) => {
        if (
          e.target.id === "cancelEditUser" ||
          e.target.id === "editUserModal" ||
          e.target.id === "closeEditUserModal" ||
          $(e.target).closest("#closeEditUserModal").length
        ) {
          state.close();
        }
      }
    );

    $modal.find(".bg-white.rounded-lg.shadow-xl").on("click", (e) => {
      e.stopPropagation();
    });

    const saveButton = $modal.find("#saveEditUser");
    saveButton.on("click", () => submitProfileModal(
      state, saveButton, () => this.validateEditUserForm(), (values) => this.saveUserChanges(user.userId, user, values)
    ));

    $modal.find("#editPhone").on("input", function () {
      const value = $(this).val();
      const cleaned = phoneUtils.cleanPhone(value);
      const formatted = phoneUtils.formatHKPhone(cleaned);
      $(this).val(formatted);
    });

    state.imageCleanup = initImageUpload("editUserImageInput", "editUserImagePreview", {
      shape: "rounded-full",
      previewSize: "20",
    });

    $modal.find("#removeUserImage").on("click", () => {
      $modal.find("#editUserImageInput").val("");
      $modal.find("#editUserImagePreview").html(`
        <div class="h-20 w-20 rounded-full bg-gray-200 flex items-center justify-center border-2 border-gray-300">
          <i class="fas fa-user text-3xl text-gray-400"></i>
        </div>
      `);
      $modal.find("#removeUserImage").remove();
    });

  },

  closeEditUserModal() {
    profileModals.get(this)?.get("edit")?.close();
  },

  generateEditUserTitle(user) {
    return `
      <div class="flex items-center gap-3 mb-4 pb-4 border-b border-gray-200 relative">
        <button
          type="button"
          id="closeEditUserModal"
          class="absolute -top-2 -right-2 bg-gray-200 hover:bg-gray-300 rounded-full w-8 h-8 flex items-center justify-center transition-colors"
        >
          <i class="fas fa-times text-xl"></i>
        </button>
        ${Avatar.render({
      src: user.profileImage,
      name: user.name || "User",
      size: "lg",
      editable: false,
    })}
        <div class="text-center">
          <h3 class="text-lg font-bold text-gray-900 mb-0.5">Edit User</h3>
          <p class="text-xs text-gray-600">@${user.username} (ID: #${String(
      user.userId
    ).padStart(6, "0")})</p>
        </div>
      </div>
    `;
  },

  generateEditUserFormHTML(user) {
    return `
      <div class="space-y-3 text-left p-4 pt-3">
        ${this.renderProfileImageSection(user)}
        ${this.renderPersonalInfoSection(user)}
        ${this.renderContactInfoSection(user)}
        ${this.renderAccountSettingsSection(user)}
        ${this.renderLastUpdatedSection(user)}
      </div>
    `;
  },

  renderProfileImageSection(user) {
    const defaultImage = user.profileImage || null;

    return `
      <div class="bg-indigo-50 rounded-lg p-2.5 border border-indigo-200">
        <h4 class="text-xs font-semibold text-indigo-700 uppercase mb-2 flex items-center gap-1.5">
          <i class="fas fa-image text-indigo-600 text-sm"></i>
          Profile Picture
        </h4>
        <div class="flex items-center gap-4">
          <div id="usersTableContainer" class="mt-6"></div>
          <div class="flex-1">
            <input
              type="file"
              id="editUserImageInput"
              accept="image/*"
              class="block w-full text-xs text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-indigo-100 file:text-indigo-700 hover:file:bg-indigo-200 cursor-pointer"
            />
            <p class="mt-1 text-xs text-gray-500">PNG, JPG, GIF up to 5MB</p>
            ${defaultImage
        ? `<button type="button" id="removeUserImage" class="mt-1 text-xs text-red-600 hover:text-red-700">
                    <i class="fas fa-times mr-1"></i>Remove image
                  </button>`
        : ""
      }
          </div>
        </div>
      </div>
    `;
  },

  renderPersonalInfoSection(user) {
    return `
      <div class="bg-gray-50 rounded-lg p-3 border border-gray-200">
        <h4 class="text-xs font-semibold text-gray-700 uppercase mb-2.5 flex items-center gap-2">
          <i class="fas fa-user-circle text-indigo-600"></i>
          Personal Information
        </h4>
        <div class="space-y-2.5">
          ${FormComponents.select({
      id: "editTitle",
      label: "Title",
      value: user.title || "",
      options: [
        { value: "", label: "None" },
        { value: "Mr.", label: "Mr." },
        { value: "Ms.", label: "Ms." },
        { value: "Mrs.", label: "Mrs." },
        { value: "Dr.", label: "Dr." },
        { value: "Prof.", label: "Prof." },
      ],
    })}
          ${FormComponents.input({
      id: "editName",
      label: "Full Name",
      value: user.name,
      required: true,
      placeholder: "e.g., John Doe",
    })}
          ${FormComponents.select({
      id: "editGender",
      label: "Gender",
      value: user.gender || "prefer_not_to_say",
      options: [
        { value: "male", label: "Male" },
        { value: "female", label: "Female" },
        { value: "prefer_not_to_say", label: "Prefer not to say" },
      ],
    })}
          ${FormComponents.input({
      id: "editBirthday",
      type: "date",
      label: "Birthday",
      value: user.birthday
        ? dayjs(user.birthday).format("YYYY-MM-DD")
        : "",
    })}
        </div>
      </div>
    `;
  },

  renderContactInfoSection(user) {
    return `
      <div class="bg-blue-50 rounded-lg p-2.5 border border-blue-200">
        <h4 class="text-xs font-semibold text-blue-700 uppercase mb-2 flex items-center gap-1.5">
          <i class="fas fa-envelope text-blue-600 text-sm"></i>
          Contact Information
        </h4>
        <div class="space-y-2">
          ${FormComponents.input({
      id: "editEmail",
      type: "email",
      label: "Email Address",
      value: user.email,
      required: true,
      placeholder: "user@example.com",
    })}
          ${FormComponents.input({
      id: "editPhone",
      type: "tel",
      label: "Phone Number (Hong Kong)",
      value: user.phone ? phoneUtils.formatHKPhone(user.phone) : "",
      placeholder: "9123 4567",
    })}
        </div>
      </div>
    `;
  },

  renderAccountSettingsSection(user) {
    return `
      <div class="bg-purple-50 rounded-lg p-2.5 border border-purple-200">
        <h4 class="text-xs font-semibold text-purple-700 uppercase mb-2 flex items-center gap-1.5">
          <i class="fas fa-user-shield text-purple-600 text-sm"></i>
          Account Settings
        </h4>
        <div class="space-y-2">
          <div class="bg-white rounded p-2 border border-gray-200">
            <label class="block text-xs font-medium text-gray-700 mb-1">Username</label>
            <input
              type="text"
              value="@${user.username}"
              class="w-full px-2.5 py-1.5 text-sm font-mono bg-gray-50 border border-gray-300 rounded text-gray-500 cursor-not-allowed"
              readonly
              disabled
            />
            <p class="text-xs text-gray-500 mt-1">Username cannot be changed</p>
          </div>
          ${FormComponents.select({
      id: "editRole",
      label: "User Role",
      value: user.role,
      options: [
        { value: "user", label: "User" },
        { value: "admin", label: "Admin" },
      ],
      required: true,
    })}
          ${FormComponents.select({
      id: "editStatus",
      label: "Account Status",
      value: user.status,
      options: [
        { value: "active", label: "Active" },
        { value: "suspended", label: "Suspended" },
      ],
      required: true,
    })}
        </div>
      </div>
    `;
  },

  renderLastUpdatedSection(user) {
    const lastUpdate = user.updatedAt
      ? dayjs(user.updatedAt).format("MMM D, YYYY [at] h:mm A")
      : "Never";

    return `
      <div class="bg-gray-50 rounded-lg p-2 border border-gray-200">
        <p class="text-xs text-gray-600">
          <i class="fas fa-clock mr-1 text-sm"></i>
          <strong>Last Updated:</strong> ${lastUpdate}
        </p>
      </div>
    `;
  },

  async validateEditUserForm() {
    const title = $("#editTitle").val();
    const name = $("#editName").val().trim();
    const gender = $("#editGender").val();
    const birthday = $("#editBirthday").val();
    const email = $("#editEmail").val().trim();
    const phone = phoneUtils.cleanPhone($("#editPhone").val());
    const role = $("#editRole").val();
    const status = $("#editStatus").val();

    if (!name || !email) {
      notify.error("Please fill in all required fields");
      return false;
    }

    if (!userService.validateEmail(email)) {
      notify.error("Please enter a valid email address");
      return false;
    }

    if (phone && !userService.validatePhone(phone)) {
      notify.error("Invalid HK phone number (8 digits, starts with 2-9)");
      return false;
    }

    if (birthday && dayjs(birthday).isAfter(dayjs())) {
      notify.error("Birthday cannot be in the future");
      return false;
    }

    const profileImage = await getImageDataURL("editUserImageInput");

    return {
      title,
      name,
      gender,
      birthday,
      email,
      phone,
      role,
      status,
      profileImage,
    };
  },

  async saveUserChanges(userId, originalUser, formValues) {
    const changes = this.detectUserChanges(originalUser, formValues);

    if (changes.length === 0) {
      Toast.info("No changes were detected", "No Updates");
      return;
    }

    try {
      const updateData = { ...formValues };
      if (formValues.profileImage) {
        updateData.profileImage = formValues.profileImage;
      } else if (formValues.profileImage === null) {
        updateData.profileImage = null;
      } else {
        updateData.profileImage = originalUser.profileImage;
      }

      const updatedUser = await adminUserService.update(
        originalUser.id,
        updateData
      );
      if (!updatedUser) {
        throw new Error("Invalid update user response");
      }

      this.allUsers = this.allUsers.map((u) =>
        String(u.userId) === String(userId) ? { ...updatedUser } : u
      );
      this.renderDataTable();
      this.renderStats();

      Toast.success(
        `${formValues.name}'s profile has been updated successfully`,
        "User Updated"
      );
    } catch (error) {
      console.error("Update user error:", error);
      Toast.error("Failed to update user profile. Please try again.", "Update Failed");
      throw error;
    }
  },

  detectUserChanges(originalUser, formValues) {
    const changes = [];
    const fields = [
      { key: "title", label: "Title", original: originalUser.title || "" },
      { key: "name", label: "Name", original: originalUser.name },
      { key: "gender", label: "Gender", original: originalUser.gender },
      { key: "birthday", label: "Birthday", original: originalUser.birthday },
      { key: "email", label: "Email", original: originalUser.email },
      { key: "phone", label: "Phone", original: originalUser.phone },
      { key: "role", label: "Role", original: originalUser.role },
      { key: "status", label: "Status", original: originalUser.status },
    ];

    fields.forEach((field) => {
      if (formValues[field.key] !== field.original) {
        changes.push(field.label);
      }
    });

    return changes;
  },

  async toggleUserStatus(userId) {
    const user = this.allUsers.find((u) => String(u.userId) === String(userId));
    if (!user) {
      Toast.error("The requested user could not be found", "User Not Found");
      return;
    }

    const newStatus = user.status === "active" ? "suspended" : "active";

    const result = await Swal.fire({
      title: `${newStatus === "suspended" ? "Suspend" : "Activate"} User?`,
      html: `
        <p class="text-gray-700">Are you sure you want to ${newStatus === "suspended" ? "suspend" : "activate"
        } <strong>${escapeHtml(user.name)}</strong> (@${escapeHtml(user.username)})?</p>
        ${newStatus === "suspended"
          ? "<p class=\"text-sm text-red-600 mt-2\">This user will not be able to log in or make bookings.</p>"
          : "<p class=\"text-sm text-green-600 mt-2\">This user will be able to log in and make bookings.</p>"
        }
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: `Yes, ${newStatus === "suspended" ? "Suspend" : "Activate"
        }`,
      cancelButtonText: "Cancel",
      confirmButtonColor:
        newStatus === "suspended" ? SwalColors.danger : SwalColors.success,
    });

    if (result.isConfirmed) {
      try {
        const updatedUser = await adminUserService.toggleStatus(
          user.id,
          newStatus
        );
        if (!updatedUser) {
          throw new Error("Invalid update user response");
        }

        this.allUsers = this.allUsers.map((u) =>
          String(u.userId) === String(userId) ? { ...updatedUser } : u
        );
        this.renderDataTable();
        this.renderStats();

        notify.success(
          `User ${newStatus === "suspended" ? "suspended" : "activated"
          } successfully!`
        );
      } catch (error) {
        console.error("Toggle user status error:", error);
        handleApiError(error, "Failed to update user status");
      }
    }
  },

  async deleteUser(userId) {
    const user = this.allUsers.find((u) => String(u.userId) === String(userId));
    if (!user) {
      notify.error("User not found");
      return;
    }

    const userBookings = await bookingService.getUserBookings(user.id);
    const bookingCount = userBookings.length;

    const result = await Swal.fire({
      title: "Delete User?",
      html: `
        <div class="text-left">
          <p class="text-gray-700 mb-4">Are you sure you want to delete <strong>${escapeHtml(user.name)}</strong> (@${escapeHtml(user.username)})?</p>
          ${bookingCount > 0 ? `
            <div class="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-4">
              <p class="text-yellow-800 font-semibold mb-2">
                <i class="fas fa-ticket-alt mr-2"></i>User has ${bookingCount} booking${bookingCount > 1 ? "s" : ""}
              </p>
              <p class="text-sm text-yellow-700">
                All bookings associated with this user will also be permanently deleted.
              </p>
            </div>
          ` : ""}
          <div class="bg-red-50 border border-red-200 rounded-lg p-4">
            <p class="text-red-800 font-semibold mb-2">
              <i class="fas fa-exclamation-triangle mr-2"></i>Warning
            </p>
            <ul class="text-sm text-red-700 space-y-1">
              <li>• This action cannot be undone</li>
              <li>• User account will be permanently deleted</li>
              ${bookingCount > 0 ? `<li>• ${bookingCount} booking${bookingCount > 1 ? "s" : ""} will be permanently deleted</li>` : ""}
            </ul>
          </div>
        </div>
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Yes, Delete User",
      cancelButtonText: "Cancel",
      confirmButtonColor: SwalColors.danger,
      input: "checkbox",
      inputPlaceholder: "I understand this action is permanent",
      inputValidator: (result) => {
        return !result && "You must confirm before proceeding";
      },
    });

    if (result.isConfirmed) {
      try {
        await adminUserService.remove(user.id);

        this.allUsers = this.allUsers.filter(
          (u) => String(u.userId) !== String(userId)
        );
        this.renderDataTable();
        this.renderStats();

        notify.deleted(`User ${user.username} deleted successfully!`);
      } catch (error) {
        console.error("Delete user error:", error);
        handleApiError(error, "Failed to delete user");
      }
    }
  },

  async addUser() {
    this.showAddUserModal();
  },

  showAddUserModal() {
    const modalHTML = `
      <div id="addUserModal" class="fixed inset-0 z-50 overflow-hidden flex items-center justify-center bg-black bg-opacity-50 p-4">
        <div class="bg-white rounded-lg shadow-xl w-full max-w-md max-h-[95vh] flex flex-col">
          ${this.generateAddUserTitle()}

          <div class="flex-1 overflow-y-auto">
            ${this.generateAddUserFormHTML()}
          </div>

          <div class="border-t border-gray-200 px-4 py-3 flex justify-end gap-3 bg-gray-50">
            <button
              type="button"
              id="cancelAddUser"
              class="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <i class="fas fa-times mr-2"></i>Cancel
            </button>
            <button
              type="button"
              id="saveAddUser"
              class="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
            >
              <i class="fas fa-user-plus mr-2"></i>Create User
            </button>
          </div>
        </div>
      </div>
    `;

    const state = mountProfileModal(this, "add", modalHTML);
    const $modal = state.root;

    $modal.find("#cancelAddUser, #closeAddUserModal").add($modal).on("click", (e) => {
      if (
        e.target.id === "cancelAddUser" ||
        e.target.id === "addUserModal" ||
        e.target.id === "closeAddUserModal" ||
        $(e.target).closest("#closeAddUserModal").length
      ) {
        state.close();
      }
    });

    $modal.find(".bg-white.rounded-lg.shadow-xl").on("click", (e) => {
      e.stopPropagation();
    });

    const saveButton = $modal.find("#saveAddUser");
    saveButton.on("click", () => submitProfileModal(
      state, saveButton, () => this.validateAddUserForm(), (values) => this.createNewUser(values)
    ));

    $modal.find("#newPhone").on("input", function () {
      const value = $(this).val();
      const cleaned = phoneUtils.cleanPhone(value);
      const formatted = phoneUtils.formatHKPhone(cleaned);
      $(this).val(formatted);
    });

    state.imageCleanup = initImageUpload("newUserImageInput", "newUserImagePreview", {
      shape: "rounded-full",
      previewSize: "20",
    });

  },

  closeAddUserModal() {
    profileModals.get(this)?.get("add")?.close();
  },
};
