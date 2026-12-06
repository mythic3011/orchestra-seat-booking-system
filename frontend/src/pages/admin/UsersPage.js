
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import Papa from "papaparse";
import Swal from "sweetalert2";
import { UserModals } from "./UsersPage.modals.js";

import { Avatar } from "@components/common/Avatar.js";
import { createDataTable } from "@components/DataTable.js";
import { createEmptyState } from "@components/EmptyState.js";
import { FormComponents } from "@components/FormComponents.js";
import { initImageUpload, getImageDataURL } from "@components/ImageUpload.js";
import { createLoadingState } from "@components/LoadingState.js";
import { Toast } from "@components/Toast.js";
import { adminUserService } from "@services/adminUserService.js";
import { userAPI, handleApiError } from "@services/apiClient.js";
import { bookingService } from "@services/bookingService.js";

import { ResponseExtractor } from "@services/responseExtractor.js";
import { statsService } from "@services/statsService.js";
import { userService } from "@services/userService.js";
import { SwalColors } from "@utils/colors.js";
import { phoneUtils } from "@utils/forms/phoneFormat.js";
import { notify } from "@utils/ui/notification.js";
import { escapeHtml } from "@utils/utils.js";
import { scrollbarUtils } from "@utils/ui/scrollbar.js";
import { userListMethods } from "./users/list.js";
import { userProfileMethods } from "./users/profile.js";
import { userAccountMethods } from "./users/accounts.js";

dayjs.extend(relativeTime);

export default {
  title: "User Management | Admin",
  allUsers: [],
  filteredUsers: [],
  selectedUsers: new Set(),

  async render() {
    return `
      <main class="container mx-auto px-4 py-8">
        <div class="max-w-7xl mx-auto">
          <div class="flex justify-between items-center mb-8">
            <div>
              <h1 class="text-3xl font-bold text-gray-900">
                <i class="fas fa-users text-indigo-600 mr-3"></i>User Management
              </h1>
              <p class="text-gray-600 mt-2">View and manage all registered users</p>
            </div>
            <button
              id="createUserBtn"
              class="px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 shadow-md transition-colors flex items-center gap-2"
            >
              <i class="fas fa-user-plus"></i>
              <span>Create User</span>
            </button>
          </div>

          <div id="userStats" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
          </div>

          <div class="flex items-center gap-3 mb-6">
            <button
              id="importUsers"
              class="px-3 py-2 text-sm bg-cyan-600 text-white rounded-lg hover:bg-cyan-700 transition-colors flex items-center gap-2 shadow-sm"
            >
              <i class="fas fa-upload text-sm"></i>
              <span>Import CSV</span>
            </button>
            <button
              id="exportUsers"
              class="px-3 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors flex items-center gap-2 shadow-sm"
            >
              <i class="fas fa-download text-sm"></i>
              <span>Export CSV</span>
            </button>
          </div>

          <div id="usersTable">
            ${createLoadingState({ message: "Loading users..." })}
          </div>
        </div>
      </main>
    `;
  },

  async afterRender() {
    await this.loadUsers();
    this.attachEventListeners();
  },
  ...userListMethods,
  ...userProfileMethods,
  ...userAccountMethods,
};
