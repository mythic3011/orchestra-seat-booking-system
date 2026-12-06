import dayjs from "dayjs";
import Papa from "papaparse";
import Swal from "sweetalert2";
import { FormComponents } from "@components/FormComponents.js";
import { getImageDataURL } from "@components/ImageUpload.js";
import { adminUserService } from "@services/adminUserService.js";
import { handleApiError } from "@services/apiClient.js";
import { userService } from "@services/userService.js";
import { SwalColors } from "@utils/colors.js";
import { phoneUtils } from "@utils/forms/phoneFormat.js";
import { notify } from "@utils/ui/notification.js";

export const userAccountMethods = {
  generateAddUserTitle() {
    return `
      <div class="relative flex flex-col items-center justify-center w-full gap-2 py-3 px-4 border-b border-gray-200">
        <button
          type="button"
          id="closeAddUserModal"
          class="absolute top-2 right-2 text-gray-400 hover:text-gray-600 transition-colors"
        >
          <i class="fas fa-times text-xl"></i>
        </button>
        <div class="h-12 w-12 rounded-full bg-green-600 flex items-center justify-center border-2 border-green-400">
          <i class="fas fa-user-plus text-white text-xl"></i>
        </div>
        <div class="text-center">
          <h3 class="text-lg font-bold text-gray-900 mb-0.5">Create New User</h3>
          <p class="text-xs text-gray-600">Add a new user account</p>
        </div>
      </div>
    `;
  },

  generateAddUserFormHTML() {
    return `
      <div class="space-y-3 text-left p-4 pt-3">
        <div class="bg-indigo-50 rounded-lg p-2.5 border border-indigo-200">
          <h4 class="text-xs font-semibold text-indigo-700 uppercase mb-2 flex items-center gap-1.5">
            <i class="fas fa-image text-indigo-600 text-sm"></i>
            Profile Picture
          </h4>
          <div class="flex items-center gap-4">
            <div id="newUserImagePreview" class="flex-shrink-0">
              <div class="h-20 w-20 rounded-full bg-gray-200 flex items-center justify-center border-2 border-gray-300">
                <i class="fas fa-user text-3xl text-gray-400"></i>
              </div>
            </div>
            <div class="flex-1">
              <input
                type="file"
                id="newUserImageInput"
                accept="image/*"
                class="block w-full text-xs text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-indigo-100 file:text-indigo-700 hover:file:bg-indigo-200 cursor-pointer"
              />
              <p class="mt-1 text-xs text-gray-500">PNG, JPG, GIF up to 5MB (Optional)</p>
            </div>
          </div>
        </div>

        <div class="bg-blue-50 rounded-lg p-2.5 border border-blue-200">
          <h4 class="text-xs font-semibold text-blue-700 uppercase mb-2 flex items-center gap-1.5">
            <i class="fas fa-user text-blue-600 text-sm"></i>
            Account Information
          </h4>
          <div class="space-y-2">
            ${FormComponents.input({
      id: "newUsername",
      label: "Username",
      placeholder: "e.g., johndoe",
      required: true,
    })}
            ${FormComponents.input({
      id: "newPassword",
      type: "password",
      label: "Password",
      placeholder: "Minimum 8 characters",
      required: true,
    })}
            ${FormComponents.select({
      id: "newRole",
      label: "Role",
      options: [
        { value: "user", label: "User" },
        { value: "admin", label: "Admin" },
      ],
      required: true,
    })}
          </div>
        </div>

        <div class="bg-gray-50 rounded-lg p-2.5 border border-gray-200">
          <h4 class="text-xs font-semibold text-gray-700 uppercase mb-2 flex items-center gap-1.5">
            <i class="fas fa-user-circle text-indigo-600 text-sm"></i>
            Personal Information
          </h4>
          <div class="space-y-2">
            ${FormComponents.input({
      id: "newName",
      label: "Full Name",
      placeholder: "e.g., John Doe",
      required: true,
    })}
            ${FormComponents.select({
      id: "newGender",
      label: "Gender",
      options: [
        { value: "male", label: "Male" },
        { value: "female", label: "Female" },
        { value: "prefer_not_to_say", label: "Prefer not to say" },
      ],
      required: true,
    })}
            ${FormComponents.input({
      id: "newBirthday",
      type: "date",
      label: "Birthday",
      required: true,
    })}
          </div>
        </div>

        <div class="bg-teal-50 rounded-lg p-2.5 border border-teal-200">
          <h4 class="text-xs font-semibold text-teal-700 uppercase mb-2 flex items-center gap-1.5">
            <i class="fas fa-envelope text-teal-600 text-sm"></i>
            Contact Information
          </h4>
          <div class="space-y-2">
            ${FormComponents.input({
      id: "newEmail",
      type: "email",
      label: "Email",
      placeholder: "e.g., john@example.com",
      required: true,
    })}
            ${FormComponents.input({
      id: "newPhone",
      type: "tel",
      label: "Phone (Hong Kong)",
      placeholder: "e.g., 9123 4567",
    })}
          </div>
        </div>
      </div>
    `;
  },

  async validateAddUserForm() {
    const username = $("#newUsername").val().trim();
    const password = $("#newPassword").val();
    const name = $("#newName").val().trim();
    const email = $("#newEmail").val().trim();
    const phone = phoneUtils.cleanPhone($("#newPhone").val());
    const gender = $("#newGender").val();
    const birthday = $("#newBirthday").val();
    const role = $("#newRole").val();

    if (!username || !password || !name || !email || !birthday || !gender) {
      notify.error("Please fill in all required fields");
      return false;
    }

    if (!userService.validateUsername(username)) {
      notify.error(
        "Username: 3-20 chars, letters, numbers, underscore, hyphen"
      );
      return false;
    }

    if (this.allUsers.some((u) => u.username === username)) {
      notify.error("Username already exists");
      return false;
    }

    if (this.allUsers.some((u) => u.email === email)) {
      notify.error("Email already registered");
      return false;
    }

    if (password.length < 8) {
      notify.error("Password must be at least 8 characters");
      return false;
    }

    if (!userService.validateAge(birthday)) {
      notify.error("User must be at least 13 years old");
      return false;
    }

    if (phone && !userService.validatePhone(phone)) {
      notify.error("Invalid HK phone (8 digits, starts with 2-9)");
      return false;
    }

    const profileImage = await getImageDataURL("newUserImageInput");

    return {
      username,
      password,
      name,
      email,
      phone,
      gender,
      birthday,
      role,
      profileImage,
    };
  },

  async createNewUser(formValues) {
    try {
      const newUserData = {
        username: formValues.username,
        password: formValues.password,
        title: formValues.title || "",
        name: formValues.name,
        email: formValues.email,
        gender: formValues.gender,
        birthday: formValues.birthday,
        phone: formValues.phone || null,
        role: formValues.role,
        status: "active",
        profileImage: formValues.profileImage || null,
      };

      const createdUser = await adminUserService.create(newUserData);
      if (!createdUser) {
        throw new Error("Invalid create user response");
      }

      this.allUsers.push({ ...createdUser });
      this.renderDataTable();
      this.renderStats();

      notify.confirm(`User ${createdUser.username} created successfully!`);
    } catch (error) {
      console.error("Create user error:", error);
      handleApiError(error, "Failed to create user");
      throw error;
    }
  },

  async exportUsers() {
    const loadingNotif = notify.loading("Preparing CSV export...");

    try {
      const userData = this.filteredUsers.map((user) => ({
        "User ID": user.userId,
        UUID: user.id,
        Username: user.username,
        "Full Name": `${user.title || ""}${user.name}`.trim(),
        Email: user.email,
        Phone: user.phone ? phoneUtils.formatHKPhone(user.phone) : "",
        Gender:
          user.gender === "prefer_not_to_say" ? "Not specified" : user.gender,
        Birthday: dayjs(user.birthday).format("YYYY-MM-DD"),
        Age: dayjs().diff(dayjs(user.birthday), "year"),
        Role: user.role.charAt(0).toUpperCase() + user.role.slice(1),
        Status: user.status.charAt(0).toUpperCase() + user.status.slice(1),
        Registered: dayjs(user.createdAt).format("YYYY-MM-DD HH:mm:ss"),
        "Last Updated": user.updatedAt
          ? dayjs(user.updatedAt).format("YYYY-MM-DD HH:mm:ss")
          : "Never",
      }));

      const csv = Papa.unparse(userData, {
        quotes: true,
        header: true,
      });

      const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;",
      });

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `users-export-${dayjs().format("YYYY-MM-DD-HHmmss")}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);

      notify.dismiss(loadingNotif);
      notify.download(
        `${this.filteredUsers.length} users exported successfully!`
      );
    } catch (error) {
      notify.dismiss(loadingNotif);
      notify.error("Failed to export users: " + error.message);
      console.error("Export error:", error);
    }
  },

  async importUsers() {
    const { value: file } = await Swal.fire({
      title: "Import Users from CSV",
      html: `
        <div class="text-left space-y-4">
          <div class="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
            <p class="text-sm text-blue-800 mb-2">
              <i class="fas fa-info-circle mr-2"></i><strong>CSV Format Required:</strong>
            </p>
            <code class="text-xs bg-blue-100 p-2 rounded block">
              Username,Password,Name,Email,Phone,Gender,Birthday,Role
            </code>
          </div>
          <input type="file" id="csvFile" accept=".csv" class="w-full px-4 py-2 border border-gray-300 rounded-lg" />
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: "Import",
      confirmButtonColor: SwalColors.primary,
      preConfirm: () => {
        const fileInput = document.getElementById("csvFile");
        if (!fileInput.files[0]) {
          Swal.showValidationMessage("Please select a CSV file");
          return false;
        }
        return fileInput.files[0];
      },
    });

    if (file) {
      const loadingNotif = notify.loading("Importing users...");

      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: async (results) => {
          try {
            const result = await adminUserService.bulkCreate(
              results.data,
              this.allUsers
            );

            this.allUsers.push(...result.created);
            this.renderDataTable();
            this.renderStats();

            notify.dismiss(loadingNotif);

            await Swal.fire({
              title: "Import Complete",
              html: `
                <div class="text-left">
                  <p class="text-green-600 font-semibold mb-2">
                    <i class="fas fa-check-circle mr-2"></i>${result.imported
                } users imported successfully
                  </p>
                  ${result.errors.length > 0
                  ? `
                    <p class="text-red-600 font-semibold mt-4 mb-2">
                      <i class="fas fa-exclamation-triangle mr-2"></i>${result.errors.length
                  } errors:
                    </p>
                    <div class="bg-red-50 rounded p-3 max-h-40 overflow-y-auto">
                      <ul class="text-xs text-red-700 space-y-1">
                        ${result.errors
                    .slice(0, 10)
                    .map((e) => `<li>• ${e}</li>`)
                    .join("")}
                        ${result.errors.length > 10
                    ? `<li>... and ${result.errors.length - 10
                    } more</li>`
                    : ""
                  }
                      </ul>
                    </div>
                  `
                  : ""
                }
                </div>
              `,
              icon: result.imported > 0 ? "success" : "warning",
              confirmButtonColor: SwalColors.primary,
            });

            if (result.imported > 0) {
              notify.success(`${result.imported} users imported successfully!`);
            }
          } catch (error) {
            notify.dismiss(loadingNotif);
            notify.error("Import failed: " + error.message);
          }
        },
        error: (error) => {
          notify.dismiss(loadingNotif);
          notify.error("Failed to parse CSV: " + error.message);
        },
      });
    }
  },
};
