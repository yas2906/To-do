/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/* ==========================================================================
   AESTHETIC PASTEL TO-DO LIST - MAIN TYPESCRIPT ENGINE
   ========================================================================== */

import { db, auth } from './firebase';
import { 
  collection, 
  doc, 
  setDoc, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  onSnapshot, 
  query, 
  orderBy, 
  where,
  serverTimestamp,
  writeBatch
} from 'firebase/firestore';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signInAnonymously,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  User
} from 'firebase/auth';

// --- 1. INTERFACES & CONTEXTS ---
interface Task {
  id: string;
  title: string;
  desc?: string;
  category: 'Work' | 'Study' | 'Personal' | 'Shopping' | 'Fitness' | 'Others';
  priority: 'Low' | 'Medium' | 'High';
  dueDate?: string; // YYYY-MM-DD format
  completed: boolean;
  order: number; // Manual sorting order
  createdAt?: any;
}

type TaskCategory = Task['category'];
type TaskPriority = Task['priority'];

// --- 2. GLOBAL STATE ---
let tasks: Task[] = [];
let currentFilter: 'all' | 'active' | 'completed' = 'all';
let currentCategory: string = 'all';
let searchQuery: string = '';
let sortBy: 'custom' | 'dueDate' | 'priority' | 'alphabetical' = 'custom';
let isDarkMode: boolean = false;
let dragSrcId: string | null = null;
let editingTaskId: string | null = null;
let authMode: 'login' | 'register' | 'forgot' = 'login';
let isRegisteringSignOut: boolean = false;

// Helper to determine if user was newly created in the current session
function isNewUser(user: User): boolean {
  if (!user.metadata.creationTime || !user.metadata.lastSignInTime) {
    return false;
  }
  const created = new Date(user.metadata.creationTime).getTime();
  const signedIn = new Date(user.metadata.lastSignInTime).getTime();
  // If creation and sign in are within 60 seconds, they are a brand new user
  return Math.abs(signedIn - created) < 60000;
}

// --- 3. DOM ELEMENTS ---
// Auth UI Elements
const authWrapper = document.getElementById('auth-wrapper') as HTMLElement;
const appCard = document.getElementById('app-card') as HTMLElement;
const userProfileHeader = document.getElementById('user-profile-header') as HTMLElement;
const userEmailText = document.getElementById('user-email-text') as HTMLElement;
const logoutBtn = document.getElementById('logout-btn') as HTMLButtonElement;
const authForm = document.getElementById('auth-form') as HTMLFormElement;
const authEmail = document.getElementById('auth-email') as HTMLInputElement;
const authPassword = document.getElementById('auth-password') as HTMLInputElement;
const authSubmitBtn = document.getElementById('auth-submit-btn') as HTMLButtonElement;
const tabLogin = document.getElementById('tab-login') as HTMLButtonElement;
const tabRegister = document.getElementById('tab-register') as HTMLButtonElement;
const btnGoogleLogin = document.getElementById('btn-google-login') as HTMLButtonElement;
const btnAnonymousLogin = document.getElementById('btn-anonymous-login') as HTMLButtonElement;

// Forgot Password UI Elements
const authTitle = document.getElementById('auth-title') as HTMLElement;
const authSubtitle = document.getElementById('auth-subtitle') as HTMLElement;
const authTabs = document.getElementById('auth-tabs') as HTMLElement;
const passwordGroup = document.getElementById('password-group') as HTMLElement;
const forgotPasswordLink = document.getElementById('forgot-password-link') as HTMLButtonElement;
const forgotBackContainer = document.getElementById('forgot-back-container') as HTMLElement;
const forgotBackBtn = document.getElementById('forgot-back-btn') as HTMLButtonElement;
const authDivider = document.getElementById('auth-divider') as HTMLElement;
const socialLoginRow = document.getElementById('social-login-row') as HTMLElement;

// Unregistered Account Modal Elements
const accountErrorModal = document.getElementById('account-error-modal') as HTMLElement;
const unregisteredEmailDisplay = document.getElementById('unregistered-email-display') as HTMLElement;
const btnModalGoRegister = document.getElementById('btn-modal-go-register') as HTMLButtonElement;
const btnModalCloseError = document.getElementById('btn-modal-close-error') as HTMLButtonElement;

// Forms
const taskForm = document.getElementById('task-form') as HTMLFormElement;
const taskTitleInput = document.getElementById('task-title') as HTMLInputElement;
const taskDescInput = document.getElementById('task-desc') as HTMLTextAreaElement;
const taskDateInput = document.getElementById('task-date') as HTMLInputElement;
const addTaskBtn = document.getElementById('add-task-btn') as HTMLButtonElement;

// Search & Filters
const searchInput = document.getElementById('task-search') as HTMLInputElement;
const clearSearchBtn = document.getElementById('clear-search') as HTMLButtonElement;
const filterAllBtn = document.getElementById('filter-all') as HTMLButtonElement;
const filterActiveBtn = document.getElementById('filter-active') as HTMLButtonElement;
const filterCompletedBtn = document.getElementById('filter-completed') as HTMLButtonElement;
const categoryFiltersContainer = document.getElementById('category-filters') as HTMLElement;
const sortSelect = document.getElementById('task-sort') as HTMLSelectElement;

// Display Areas
const taskList = document.getElementById('task-list') as HTMLUListElement;
const emptyState = document.getElementById('empty-state') as HTMLElement;
const emptyAddBtn = document.getElementById('empty-add-btn') as HTMLButtonElement;
const greetingText = document.getElementById('greeting-text') as HTMLElement;
const currentDateText = document.getElementById('current-date') as HTMLElement;
const dragHint = document.getElementById('drag-hint') as HTMLElement;

// Statistics & Progress
const statsTotal = document.getElementById('stats-total') as HTMLElement;
const statsCompleted = document.getElementById('stats-completed') as HTMLElement;
const statsPending = document.getElementById('stats-pending') as HTMLElement;
const statsRate = document.getElementById('stats-rate') as HTMLElement;
const progressBarFill = document.getElementById('progress-bar-fill') as HTMLElement;
const progressPercentageText = document.getElementById('progress-percentage-text') as HTMLElement;

// Badge Counters
const countAll = document.getElementById('count-all') as HTMLElement;
const countActive = document.getElementById('count-active') as HTMLElement;
const countCompleted = document.getElementById('count-completed') as HTMLElement;

// Modals
const editModal = document.getElementById('edit-modal') as HTMLElement;
const editForm = document.getElementById('edit-form') as HTMLFormElement;
const editTaskIdInput = document.getElementById('edit-task-id') as HTMLInputElement;
const editTaskTitleInput = document.getElementById('edit-task-title') as HTMLInputElement;
const editTaskDescInput = document.getElementById('edit-task-desc') as HTMLTextAreaElement;
const editTaskDateInput = document.getElementById('edit-task-date') as HTMLInputElement;
const modalCloseBtn = document.getElementById('modal-close') as HTMLButtonElement;
const modalCancelBtn = document.getElementById('modal-cancel') as HTMLButtonElement;

// Theme controls
const themeToggle = document.getElementById('theme-toggle') as HTMLButtonElement;
const toastContainer = document.getElementById('toast-container') as HTMLElement;

// --- 4. INIT & CORE LIFECYCLE ---
document.addEventListener('DOMContentLoaded', () => {
  // Setup Dynamic Greeter & Calendar
  updateGreeting();
  updateDateDisplay();
  
  // Set default due date placeholder (today) in form
  const today = new Date().toISOString().split('T')[0];
  taskDateInput.min = today;
  if (editTaskDateInput) editTaskDateInput.min = today;

  // Load from Storage
  loadThemeSettings();

  // Listen to Auth State changes in real-time
  onAuthStateChanged(auth, (user) => {
    if (user) {
      if (isRegisteringSignOut) {
        return;
      }
      document.documentElement.classList.remove('auth-loading');
      localStorage.setItem('serene_logged_in', 'true');
      authWrapper.classList.add('hidden');
      appCard.classList.remove('hidden');
      userProfileHeader.classList.remove('hidden');
      userEmailText.innerText = user.isAnonymous ? 'Guest' : (user.email || 'User');
      loadTasks(user.uid);
    } else {
      document.documentElement.classList.remove('auth-loading');
      localStorage.removeItem('serene_logged_in');
      authWrapper.classList.remove('hidden');
      appCard.classList.add('hidden');
      userProfileHeader.classList.add('hidden');
      userEmailText.innerText = '';
      if (unsubscribeTasks) {
        unsubscribeTasks();
        unsubscribeTasks = null;
      }
      tasks = [];
      render();
    }
  });

  // Attach All Event Listeners
  setupEventListeners();

  // Initial Draw
  render();
});

// --- 5. INITIALIZE GREETINGS & TIME ---
function updateGreeting(): void {
  if (!greetingText) return;
  const currentHour = new Date().getHours();
  let greeting = 'Good Morning';
  let emoji = '🌸';

  if (currentHour >= 5 && currentHour < 12) {
    greeting = 'Good Morning';
    emoji = '🌸';
  } else if (currentHour >= 12 && currentHour < 17) {
    greeting = 'Good Afternoon';
    emoji = '☀️';
  } else if (currentHour >= 17 && currentHour < 21) {
    greeting = 'Good Evening';
    emoji = '🌙';
  } else {
    greeting = 'Rest Well';
    emoji = '✨';
  }

  greetingText.innerHTML = `${greeting} <span class="emoji">${emoji}</span>`;
}

function updateDateDisplay(): void {
  if (!currentDateText) return;
  const options: Intl.DateTimeFormatOptions = { 
    weekday: 'long', 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  };
  const today = new Date();
  currentDateText.innerText = today.toLocaleDateString('en-US', options);
}

// --- 6. TOAST NOTIFICATIONS ---
function triggerToast(message: string, type: 'success' | 'info' | 'warning' | 'danger' = 'success'): void {
  if (!toastContainer) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type} slide-up-animation`;
  
  let iconClass = 'fa-circle-check';
  if (type === 'info') iconClass = 'fa-circle-info';
  if (type === 'warning') iconClass = 'fa-triangle-exclamation';
  if (type === 'danger') iconClass = 'fa-circle-xmark';

  toast.innerHTML = `
    <i class="fa-solid ${iconClass} toast-icon"></i>
    <span class="toast-message">${message}</span>
    <button class="toast-close" aria-label="Close Notification">
      <i class="fa-solid fa-xmark"></i>
    </button>
  `;

  toastContainer.appendChild(toast);

  // Trigger entering layout frame transition
  setTimeout(() => toast.classList.add('show'), 50);

  // Auto Dismiss Toast
  const dismissTimer = setTimeout(() => {
    dismissToast(toast);
  }, 3500);

  // Manual Close Trigger
  const closeBtn = toast.querySelector('.toast-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      clearTimeout(dismissTimer);
      dismissToast(toast);
    });
  }
}

function dismissToast(toast: HTMLElement): void {
  toast.classList.remove('show');
  toast.classList.add('dismissing');
  toast.style.pointerEvents = 'none'; // Prevent double clicking or blocking interactions
  
  let removed = false;
  const forceRemove = () => {
    if (!removed) {
      removed = true;
      toast.remove();
    }
  };

  // Fallback timeout in case transitionend doesn't fire (e.g. background tab)
  const fallbackTimeout = setTimeout(forceRemove, 500);

  toast.addEventListener('transitionend', (e) => {
    // Only trigger if the transition was on the transform or opacity property
    if (e.propertyName === 'transform' || e.propertyName === 'opacity') {
      clearTimeout(fallbackTimeout);
      forceRemove();
    }
  });
}

// --- 7. FIRESTORE REAL-TIME SYNCHRONIZATION ---
let unsubscribeTasks: (() => void) | null = null;

function loadTasks(userId: string): void {
  if (unsubscribeTasks) {
    unsubscribeTasks();
  }

  const tasksColRef = collection(db, 'tasks');
  const tasksQuery = query(tasksColRef, where('userId', '==', userId));

  unsubscribeTasks = onSnapshot(tasksQuery, async (snapshot) => {
    const seedKey = `serene_seeded_${userId}`;
    const hasHadTasksKey = `serene_has_had_tasks_${userId}`;

    if (snapshot.empty) {
      // If we already recorded they had tasks or they've been seeded, do NOT re-seed
      if (localStorage.getItem(hasHadTasksKey) || localStorage.getItem(seedKey)) {
        tasks = [];
        render();
        return;
      }

      // Check if user is a brand new user who just signed up
      const currentUserObj = auth.currentUser;
      const isBrandNew = currentUserObj ? isNewUser(currentUserObj) : false;

      if (isBrandNew) {
        localStorage.setItem(seedKey, 'true');
        localStorage.setItem(hasHadTasksKey, 'true');
        
        // Seed default tasks in Firestore if it is completely empty for this user
        const defaultTasks = [
          {
            title: 'Enjoy a warm cup of herbal tea 🍵',
            desc: 'Mindful moments create a peaceful day.',
            category: 'Personal',
            priority: 'Low',
            dueDate: new Date().toISOString().split('T')[0],
            completed: false,
            order: 0,
            createdAt: serverTimestamp(),
            userId: userId
          },
          {
            title: 'Review weekly workspace goals',
            desc: 'Organize files and draft project layout designs.',
            category: 'Work',
            priority: 'High',
            dueDate: new Date().toISOString().split('T')[0],
            completed: false,
            order: 1,
            createdAt: serverTimestamp(),
            userId: userId
          },
          {
            title: 'Unpack the new books and study planner 📚',
            desc: 'A fresh chapter begins today.',
            category: 'Study',
            priority: 'Medium',
            dueDate: new Date().toISOString().split('T')[0],
            completed: true,
            order: 2,
            createdAt: serverTimestamp(),
            userId: userId
          }
        ];

        for (const t of defaultTasks) {
          await addDoc(tasksColRef, t);
        }
        return;
      } else {
        // If the user is existing and deletes all their tasks, keep it empty!
        tasks = [];
        render();
        return;
      }
    }

    tasks = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      tasks.push({
        id: docSnap.id,
        title: data.title,
        desc: data.desc,
        category: data.category,
        priority: data.priority,
        dueDate: data.dueDate,
        completed: data.completed,
        order: data.order ?? 0,
        createdAt: data.createdAt
      } as Task);
    });

    // Since they have tasks now, store that they have had tasks to prevent future auto-seeding
    if (tasks.length > 0) {
      localStorage.setItem(hasHadTasksKey, 'true');
    }

    // Sort tasks in memory to avoid Firestore composite index requirement!
    tasks.sort((a, b) => a.order - b.order);

    render();
  }, (error) => {
    console.error("Firestore loading error:", error);
    triggerToast('Error synchronizing plans with cloud database.', 'danger');
  });
}

function saveTasks(): void {
  // Handled automatically in real-time by Firestore snapshot listeners
}

// --- 8. STATE MODIFIERS ---
async function addTask(
  title: string, 
  desc: string, 
  category: TaskCategory, 
  priority: TaskPriority, 
  dueDate?: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    triggerToast('Please sign in to add tasks.', 'warning');
    return;
  }
  try {
    localStorage.setItem(`serene_has_had_tasks_${user.uid}`, 'true');
    const tasksColRef = collection(db, 'tasks');
    const newTask = {
      title,
      desc: desc.trim() || '',
      category,
      priority,
      dueDate: dueDate || '',
      completed: false,
      order: tasks.length,
      createdAt: serverTimestamp(),
      userId: user.uid
    };

    await addDoc(tasksColRef, newTask);
    triggerToast('Wonderful! Task planned successfully. 🌸', 'success');
  } catch (error) {
    console.error("Error adding task:", error);
    triggerToast('Could not save task to cloud.', 'danger');
  }
}

async function updateTask(
  id: string, 
  title: string, 
  desc: string, 
  category: TaskCategory, 
  priority: TaskPriority, 
  dueDate?: string
): Promise<void> {
  try {
    const taskDocRef = doc(db, 'tasks', id);
    await updateDoc(taskDocRef, {
      title,
      desc: desc.trim() || '',
      category,
      priority,
      dueDate: dueDate || ''
    });
    triggerToast('Task details refined successfully.', 'success');
  } catch (error) {
    console.error("Error updating task:", error);
    triggerToast('Could not update task on cloud.', 'danger');
  }
}

async function toggleTaskStatus(id: string): Promise<void> {
  const task = tasks.find(t => t.id === id);
  if (task) {
    const newCompleted = !task.completed;
    try {
      const taskDocRef = doc(db, 'tasks', id);
      await updateDoc(taskDocRef, {
        completed: newCompleted
      });
      if (newCompleted) {
        triggerToast('Beautiful! Task complete 🌸', 'success');
      } else {
        triggerToast('Task marked back to active.', 'info');
      }
    } catch (error) {
      console.error("Error toggling task:", error);
      triggerToast('Could not sync task status.', 'danger');
    }
  }
}

async function deleteTask(id: string): Promise<void> {
  try {
    const user = auth.currentUser;
    if (user) {
      localStorage.setItem(`serene_has_had_tasks_${user.uid}`, 'true');
    }

    const taskDocRef = doc(db, 'tasks', id);
    await deleteDoc(taskDocRef);
    
    // Readjust orders for remaining tasks in Firestore
    const remainingTasks = tasks.filter(t => t.id !== id);
    if (remainingTasks.length > 0) {
      const batch = writeBatch(db);
      remainingTasks.forEach((t, index) => {
        const docRef = doc(db, 'tasks', t.id);
        batch.update(docRef, { order: index });
      });
      await batch.commit();
    }

    triggerToast('Task cleared from your day.', 'warning');
  } catch (error) {
    console.error("Error deleting task:", error);
    triggerToast('Could not delete task from cloud.', 'danger');
  }
}

// --- 9. VIEW CONTROLLER (FILTER, SORT, RENDER) ---
function render(): void {
  // Update badge counts
  updateCounts();

  // Filter Tasks
  let filteredTasks = tasks.filter(task => {
    // Filter State (All / Active / Completed)
    const matchesFilter = 
      currentFilter === 'all' || 
      (currentFilter === 'active' && !task.completed) || 
      (currentFilter === 'completed' && task.completed);
    
    // Filter Category
    const matchesCategory = 
      currentCategory === 'all' || 
      task.category === currentCategory;

    // Search query
    const matchesSearch = 
      task.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
      (task.desc && task.desc.toLowerCase().includes(searchQuery.toLowerCase()));

    return matchesFilter && matchesCategory && matchesSearch;
  });

  // Sort Tasks
  filteredTasks = sortTasksList(filteredTasks);

  // Clear task list
  taskList.innerHTML = '';

  if (filteredTasks.length === 0) {
    // Show empty state
    taskList.classList.add('hidden');
    emptyState.classList.remove('hidden');
    dragHint.classList.add('hidden');
  } else {
    taskList.classList.remove('hidden');
    emptyState.classList.add('hidden');
    
    // Only show drag hint if custom order is selected and we aren't sorting dynamically
    if (sortBy === 'custom' && searchQuery === '' && currentCategory === 'all') {
      dragHint.classList.remove('hidden');
    } else {
      dragHint.classList.add('hidden');
    }

    filteredTasks.forEach(task => {
      taskList.appendChild(createTaskDOMElement(task));
    });
  }

  // Update statistics dashboards
  updateStats();
}

function sortTasksList(taskListToSort: Task[]): Task[] {
  const result = [...taskListToSort];
  
  if (sortBy === 'custom') {
    return result.sort((a, b) => a.order - b.order);
  }
  
  if (sortBy === 'dueDate') {
    return result.sort((a, b) => {
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
    });
  }

  if (sortBy === 'priority') {
    const priorityWeight = { 'High': 3, 'Medium': 2, 'Low': 1 };
    return result.sort((a, b) => priorityWeight[b.priority] - priorityWeight[a.priority]);
  }

  if (sortBy === 'alphabetical') {
    return result.sort((a, b) => a.title.localeCompare(b.title));
  }

  return result;
}

function updateCounts(): void {
  const totalAll = tasks.length;
  const totalActive = tasks.filter(t => !t.completed).length;
  const totalCompleted = tasks.filter(t => t.completed).length;

  if (countAll) countAll.innerText = String(totalAll);
  if (countActive) countActive.innerText = String(totalActive);
  if (countCompleted) countCompleted.innerText = String(totalCompleted);
}

function updateStats(): void {
  const total = tasks.length;
  const completed = tasks.filter(t => t.completed).length;
  const pending = total - completed;
  const rate = total > 0 ? Math.round((completed / total) * 100) : 0;

  if (statsTotal) statsTotal.innerText = String(total);
  if (statsCompleted) statsCompleted.innerText = String(completed);
  if (statsPending) statsPending.innerText = String(pending);
  if (statsRate) statsRate.innerText = `${rate}%`;

  // Update progress bar
  if (progressBarFill && progressPercentageText) {
    progressBarFill.style.width = `${rate}%`;
    progressPercentageText.innerText = `${rate}%`;
  }
}

// --- 10. DOM CREATOR FOR TASKS ---
function createTaskDOMElement(task: Task): HTMLLIElement {
  const li = document.createElement('li');
  li.className = `task-item slide-up-animation ${task.completed ? 'completed' : ''}`;
  li.id = task.id;
  li.setAttribute('data-category', task.category);
  
  // Set drag-and-drop capability if we are in custom sorting view
  if (sortBy === 'custom' && searchQuery === '' && currentCategory === 'all') {
    li.setAttribute('draggable', 'true');
    setupDragDropListenersForElement(li);
  } else {
    li.setAttribute('draggable', 'false');
  }

  // Overdue Check
  let isOverdue = false;
  let formattedDate = '';
  if (task.dueDate) {
    const dateObj = new Date(task.dueDate + 'T23:59:59'); // force local EOD
    const todayEod = new Date();
    todayEod.setHours(0,0,0,0);
    
    isOverdue = !task.completed && dateObj < todayEod;
    
    // Aesthetic Date formatting e.g., "Jul 12"
    formattedDate = dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  li.innerHTML = `
    <!-- Custom Checkbox -->
    <div class="checkbox-container">
      <input type="checkbox" class="custom-checkbox" id="check_${task.id}" ${task.completed ? 'checked' : ''}>
      <span class="checkmark">
        <i class="fa-solid fa-check"></i>
      </span>
    </div>

    <!-- Task Body details -->
    <div class="task-body">
      <span class="task-title" id="title_${task.id}">${escapeHtml(task.title)}</span>
      ${task.desc ? `<p class="task-description">${escapeHtml(task.desc)}</p>` : ''}
      
      <!-- Badges -->
      <div class="task-badges">
        <!-- Category Badge -->
        <span class="mini-badge mini-badge-${task.category.toLowerCase()}">
          <i class="${getCategoryIcon(task.category)} mr-1"></i>${task.category}
        </span>
        
        <!-- Priority Badge -->
        <span class="mini-badge mini-badge-${task.priority.toLowerCase()}">
          ${task.priority}
        </span>

        <!-- Due Date Badge -->
        ${task.dueDate ? `
          <span class="mini-badge mini-badge-date ${isOverdue ? 'overdue' : ''}">
            <i class="fa-regular fa-calendar-days mr-1"></i>
            ${isOverdue ? 'Overdue - ' : ''}${formattedDate}
          </span>
        ` : ''}
      </div>
    </div>

    <!-- Action Buttons -->
    <div class="task-actions">
      <button class="action-btn action-btn-edit ripple" title="Edit Task" aria-label="Edit task">
        <i class="fa-regular fa-pen-to-square"></i>
      </button>
      <button class="action-btn action-btn-delete ripple" title="Clear Task" aria-label="Delete task">
        <i class="fa-regular fa-trash-can"></i>
      </button>
    </div>
  `;

  // Attach dynamic event listeners for task-specific interactivity
  const checkbox = li.querySelector('.custom-checkbox') as HTMLInputElement;
  checkbox.addEventListener('change', () => toggleTaskStatus(task.id));

  const editBtn = li.querySelector('.action-btn-edit') as HTMLButtonElement;
  editBtn.addEventListener('click', () => openEditModal(task));

  const deleteBtn = li.querySelector('.action-btn-delete') as HTMLButtonElement;
  deleteBtn.addEventListener('click', () => deleteTask(task.id));

  return li;
}

// --- 11. HELPER UTILITIES ---
function escapeHtml(str: string): string {
  const div = document.createElement('div');
  div.innerText = str;
  return div.innerHTML;
}

function getCategoryIcon(cat: TaskCategory): string {
  switch (cat) {
    case 'Work': return 'fa-solid fa-briefcase';
    case 'Study': return 'fa-solid fa-book';
    case 'Personal': return 'fa-solid fa-house';
    case 'Shopping': return 'fa-solid fa-cart-shopping';
    case 'Fitness': return 'fa-solid fa-dumbbell';
    default: return 'fa-solid fa-heart';
  }
}

// --- 12. DRAG AND DROP HANDLERS ---
function setupDragDropListenersForElement(el: HTMLElement): void {
  el.addEventListener('dragstart', handleDragStart);
  el.addEventListener('dragenter', handleDragEnter);
  el.addEventListener('dragover', handleDragOver);
  el.addEventListener('dragleave', handleDragLeave);
  el.addEventListener('drop', handleDrop);
  el.addEventListener('dragend', handleDragEnd);
}

function handleDragStart(this: HTMLElement, e: DragEvent): void {
  dragSrcId = this.id;
  this.classList.add('dragging');
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', this.id);
  }
}

function handleDragOver(e: DragEvent): void {
  if (e.preventDefault) {
    e.preventDefault(); // Necessary to allow dropping
  }
  return;
}

function handleDragEnter(this: HTMLElement): void {
  // Add a soft boundary/visual style when dragging over
  if (this.id !== dragSrcId) {
    this.style.borderColor = 'var(--pastel-lavender)';
    this.style.borderWidth = '1px';
  }
}

function handleDragLeave(this: HTMLElement): void {
  this.style.borderColor = '';
  this.style.borderWidth = '';
}

async function handleDrop(this: HTMLElement, e: DragEvent): Promise<void> {
  e.stopPropagation();
  e.preventDefault();

  const droppedId = e.dataTransfer ? e.dataTransfer.getData('text/plain') : null;
  const targetId = this.id;

  if (droppedId && droppedId !== targetId) {
    const droppedIndex = tasks.findIndex(t => t.id === droppedId);
    const targetIndex = tasks.findIndex(t => t.id === targetId);

    if (droppedIndex !== -1 && targetIndex !== -1) {
      // Shift array element position locally
      const updatedTasks = [...tasks];
      const [draggedItem] = updatedTasks.splice(droppedIndex, 1);
      updatedTasks.splice(targetIndex, 0, draggedItem);

      try {
        const batch = writeBatch(db);
        // Re-assign order properties explicitly in Firestore
        updatedTasks.forEach((t, i) => {
          const docRef = doc(db, 'tasks', t.id);
          batch.update(docRef, { order: i });
        });
        await batch.commit();
        triggerToast('Task sequence updated.', 'info');
      } catch (error) {
        console.error("Error saving drag drop sequence:", error);
        triggerToast('Could not save task sequence to cloud.', 'danger');
      }
    }
  }
}

function handleDragEnd(this: HTMLElement): void {
  this.classList.remove('dragging');
  // Reset all borders
  const listItems = taskList.querySelectorAll('.task-item');
  listItems.forEach(item => {
    (item as HTMLElement).style.borderColor = '';
    (item as HTMLElement).style.borderWidth = '';
  });
}

// --- 13. EDIT MODAL INTERACTIONS ---
function openEditModal(task: Task): void {
  editingTaskId = task.id;
  editTaskIdInput.value = task.id;
  editTaskTitleInput.value = task.title;
  editTaskDescInput.value = task.desc || '';
  editTaskDateInput.value = task.dueDate || '';

  // Select Category in Radio Group
  const categoryRadio = editForm.querySelector(`input[name="edit-task-category"][value="${task.category}"]`) as HTMLInputElement;
  if (categoryRadio) categoryRadio.checked = true;

  // Select Priority in Radio Group
  const priorityRadio = editForm.querySelector(`input[name="edit-task-priority"][value="${task.priority}"]`) as HTMLInputElement;
  if (priorityRadio) priorityRadio.checked = true;

  // Render view
  editModal.classList.remove('hidden');
}

function closeEditModal(): void {
  editModal.classList.add('hidden');
  editingTaskId = null;
  editForm.reset();
}

// --- 14. THEME (DARK / LIGHT MODE) ---
function loadThemeSettings(): void {
  const savedTheme = localStorage.getItem('serene_todo_theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  
  if (savedTheme === 'dark' || (!savedTheme && prefersDark)) {
    enableDarkMode(true);
  } else {
    enableDarkMode(false);
  }
}

function enableDarkMode(enable: boolean): void {
  isDarkMode = enable;
  const body = document.body;
  const darkIcon = themeToggle.querySelector('.theme-icon-dark') as HTMLElement;
  const lightIcon = themeToggle.querySelector('.theme-icon-light') as HTMLElement;

  if (enable) {
    body.classList.remove('light-mode');
    body.classList.add('dark-mode');
    localStorage.setItem('serene_todo_theme', 'dark');
    if (darkIcon) darkIcon.classList.add('hidden');
    if (lightIcon) lightIcon.classList.remove('hidden');
  } else {
    body.classList.remove('dark-mode');
    body.classList.add('light-mode');
    localStorage.setItem('serene_todo_theme', 'light');
    if (darkIcon) darkIcon.classList.remove('hidden');
    if (lightIcon) lightIcon.classList.add('hidden');
  }
}

// --- 15. EVENTS ATTACHMENTS ---
function setupEventListeners(): void {
  // Helpers to switch auth modes
  const resetToLogin = () => {
    authMode = 'login';
    passwordGroup.classList.remove('hidden');
    authPassword.required = true;
    authTabs.classList.remove('hidden');
    authDivider.classList.remove('hidden');
    socialLoginRow.classList.remove('hidden');
    authTitle.innerText = 'Welcome to Serene Space';
    authSubtitle.innerText = 'A peaceful place to organize and achieve your daily goals.';
    authSubmitBtn.innerText = 'Sign In 🌸';
    forgotBackContainer.classList.add('hidden');
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
    authForm.reset();
  };

  const switchToForgotPassword = () => {
    authMode = 'forgot';
    passwordGroup.classList.add('hidden');
    authPassword.required = false;
    authTabs.classList.add('hidden');
    authDivider.classList.add('hidden');
    socialLoginRow.classList.add('hidden');
    authTitle.innerText = 'Reset Password';
    authSubtitle.innerText = 'Enter your email to receive a password recovery link.';
    authSubmitBtn.innerText = 'Send Reset Email 🌸';
    forgotBackContainer.classList.remove('hidden');
  };

  // Forgot password triggers
  forgotPasswordLink.addEventListener('click', (e) => {
    e.preventDefault();
    switchToForgotPassword();
  });

  forgotBackBtn.addEventListener('click', (e) => {
    e.preventDefault();
    resetToLogin();
  });

  // Auth Tab Switching
  tabLogin.addEventListener('click', () => {
    resetToLogin();
  });

  const switchToRegister = () => {
    authMode = 'register';
    tabRegister.classList.add('active');
    tabLogin.classList.remove('active');
    authSubmitBtn.innerText = 'Register 🌸';
    passwordGroup.classList.remove('hidden');
    authPassword.required = true;
    authTabs.classList.remove('hidden');
    authDivider.classList.remove('hidden');
    socialLoginRow.classList.remove('hidden');
    authTitle.innerText = 'Welcome to Serene Space';
    authSubtitle.innerText = 'A peaceful place to organize and achieve your daily goals.';
    forgotBackContainer.classList.add('hidden');
    authForm.reset();
  };

  tabRegister.addEventListener('click', () => {
    switchToRegister();
  });

  // Unregistered Account Modal Event Listeners
  btnModalCloseError.addEventListener('click', () => {
    accountErrorModal.classList.add('hidden');
  });

  btnModalGoRegister.addEventListener('click', () => {
    accountErrorModal.classList.add('hidden');
    switchToRegister();
    // Keep the typed email in the input field
    const typedEmail = authEmail.value.trim();
    if (typedEmail) {
      authEmail.value = typedEmail;
    }
  });

  // Auth form submit (Sign In / Register / Password Reset)
  authForm.addEventListener('submit', async (e: Event) => {
    e.preventDefault();

    const email = authEmail.value.trim();
    const password = authPassword.value;

    if (authMode !== 'forgot' && (!email || !password)) return;
    if (authMode === 'forgot' && !email) return;

    authSubmitBtn.disabled = true;
    const originalText = authSubmitBtn.innerText;
    
    if (authMode === 'login') {
      authSubmitBtn.innerText = 'Signing In...';
    } else if (authMode === 'register') {
      authSubmitBtn.innerText = 'Registering...';
    } else {
      authSubmitBtn.innerText = 'Sending Link...';
    }

    try {
      if (authMode === 'login') {
        await signInWithEmailAndPassword(auth, email, password);
        triggerToast('Welcome back! Let\'s plan your day. 🌸', 'success');
      } else if (authMode === 'register') {
        isRegisteringSignOut = true;
        await createUserWithEmailAndPassword(auth, email, password);
        await signOut(auth);
        isRegisteringSignOut = false;

        triggerToast('Account created successfully! Please sign in with your credentials. 🌸', 'success');

        // Toggle the UI back to Sign In
        resetToLogin();
      } else {
        // forgot password mode
        await sendPasswordResetEmail(auth, email);
        triggerToast('Password reset link sent to your email address! 🌸', 'success');
        
        // Display a warning toast asking them to check spam or email ID
        setTimeout(() => {
          triggerToast('If you don\'t get the email, please check your spam folder or verify the provided email ID.', 'warning');
        }, 800);

        resetToLogin();

        // Display a warning on the screen subtitle
        authSubtitle.innerHTML = '<span style="color: var(--pastel-lavender); font-weight: 600;">Reset link sent!</span> If you don\'t get the mail, check your spam/junk folder or the registered email ID.';
      }
    } catch (err: any) {
      isRegisteringSignOut = false;
      console.warn('Auth error:', err);
      let errMsg = 'Authentication failed. Please try again.';
      if (err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
        errMsg = 'No account found with this email. Please register.';
        unregisteredEmailDisplay.innerText = email;
        accountErrorModal.classList.remove('hidden');
      } else if (err.code === 'auth/email-already-in-use') {
        errMsg = 'This email is already registered. Please sign in.';
      } else if (err.code === 'auth/weak-password') {
        errMsg = 'Password must be at least 6 characters.';
      } else if (err.code === 'auth/invalid-email') {
        errMsg = 'Please enter a valid email address.';
      } else if (err.code === 'auth/user-disabled') {
        errMsg = 'This account has been disabled.';
      }
      triggerToast(errMsg, 'danger');
    } finally {
      authSubmitBtn.disabled = false;
      if (authMode === 'login') {
        authSubmitBtn.innerText = 'Sign In 🌸';
      } else if (authMode === 'register') {
        authSubmitBtn.innerText = 'Register 🌸';
      } else {
        authSubmitBtn.innerText = 'Send Reset Email 🌸';
      }
    }
  });

  // Google Sign In
  btnGoogleLogin.addEventListener('click', async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
      triggerToast('Signed in with Google! 🌸', 'success');
    } catch (err: any) {
      console.warn('Google Auth error:', err);
      if (err.code === 'auth/operation-not-allowed') {
        triggerToast('Google Sign-In is not enabled in your Firebase Console. Please enable it under Build > Authentication > Sign-in method.', 'danger');
      } else {
        triggerToast('Google Sign-In failed or cancelled.', 'danger');
      }
    }
  });

  // Anonymous Guest Access
  btnAnonymousLogin.addEventListener('click', async () => {
    try {
      await signInAnonymously(auth);
      triggerToast('Signed in as a Guest! 🌸', 'success');
    } catch (err: any) {
      console.warn('Anonymous Auth error:', err);
      if (err.code === 'auth/admin-restricted-operation' || err.code === 'auth/operation-not-allowed') {
        triggerToast('Guest access is not enabled! Please enable the "Anonymous" sign-in provider in your Firebase Console (Build > Authentication > Sign-in method).', 'danger');
      } else {
        triggerToast('Guest Sign-In failed. Please use Email Sign In/Register.', 'danger');
      }
    }
  });

  // Logout Action
  logoutBtn.addEventListener('click', async () => {
    try {
      await signOut(auth);
      triggerToast('Goodbye! Have a serene day. 🌸', 'info');
    } catch (err: any) {
      console.warn('Sign out error:', err);
      triggerToast('Could not sign out.', 'danger');
    }
  });

  // Add Task Submission
  taskForm.addEventListener('submit', (e: Event) => {
    e.preventDefault();

    const title = taskTitleInput.value.trim();
    const desc = taskDescInput.value.trim();
    const dueDate = taskDateInput.value;

    const activeCategoryRadio = taskForm.querySelector('input[name="task-category"]:checked') as HTMLInputElement;
    const category = activeCategoryRadio ? (activeCategoryRadio.value as TaskCategory) : 'Others';

    const activePriorityRadio = taskForm.querySelector('input[name="task-priority"]:checked') as HTMLInputElement;
    const priority = activePriorityRadio ? (activePriorityRadio.value as TaskPriority) : 'Low';

    if (title) {
      addTask(title, desc, category, priority, dueDate);
      taskForm.reset();
      
      // Keep work category selected by default after reset
      const defaultCategoryRadio = taskForm.querySelector('input[id="cat-work"]') as HTMLInputElement;
      if (defaultCategoryRadio) defaultCategoryRadio.checked = true;

      // Keep low priority selected by default
      const defaultPriorityRadio = taskForm.querySelector('input[id="pri-low"]') as HTMLInputElement;
      if (defaultPriorityRadio) defaultPriorityRadio.checked = true;
    }
  });

  // Edit Task Submission
  editForm.addEventListener('submit', (e: Event) => {
    e.preventDefault();
    if (!editingTaskId) return;

    const title = editTaskTitleInput.value.trim();
    const desc = editTaskDescInput.value.trim();
    const dueDate = editTaskDateInput.value;

    const categoryRadio = editForm.querySelector('input[name="edit-task-category"]:checked') as HTMLInputElement;
    const category = categoryRadio ? (categoryRadio.value as TaskCategory) : 'Others';

    const priorityRadio = editForm.querySelector('input[name="edit-task-priority"]:checked') as HTMLInputElement;
    const priority = priorityRadio ? (priorityRadio.value as TaskPriority) : 'Low';

    if (title) {
      updateTask(editingTaskId, title, desc, category, priority, dueDate);
      closeEditModal();
    }
  });

  // Close Modals
  modalCloseBtn.addEventListener('click', closeEditModal);
  modalCancelBtn.addEventListener('click', closeEditModal);
  editModal.addEventListener('click', (e) => {
    if (e.target === editModal) closeEditModal();
  });

  // Theme Toggle Event
  themeToggle.addEventListener('click', (e) => {
    enableDarkMode(!isDarkMode);
    createRipple(e, themeToggle);
    triggerToast(`Switched to ${isDarkMode ? 'Midnight Calming' : 'Soft Daylight'} theme.`, 'info');
  });

  // Search Filter Events
  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim();
    if (searchQuery !== '') {
      clearSearchBtn.classList.remove('hidden');
    } else {
      clearSearchBtn.classList.add('hidden');
    }
    render();
  });

  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    clearSearchBtn.classList.add('hidden');
    render();
  });

  // Filter Buttons Event Listeners (All, Active, Completed)
  filterAllBtn.addEventListener('click', () => {
    setActiveFilter(filterAllBtn, 'all');
  });

  filterActiveBtn.addEventListener('click', () => {
    setActiveFilter(filterActiveBtn, 'active');
  });

  filterCompletedBtn.addEventListener('click', () => {
    setActiveFilter(filterCompletedBtn, 'completed');
  });

  // Quick category filters row
  categoryFiltersContainer.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const btn = target.closest('.cat-filter-btn') as HTMLButtonElement;
    if (!btn) return;

    categoryFiltersContainer.querySelectorAll('.cat-filter-btn').forEach(b => {
      b.classList.remove('active');
    });
    btn.classList.add('active');

    currentCategory = btn.getAttribute('data-category') || 'all';
    render();
  });

  // Sort dropdown
  sortSelect.addEventListener('change', () => {
    sortBy = sortSelect.value as any;
    render();
  });

  // Empty state CTA Button
  if (emptyAddBtn) {
    emptyAddBtn.addEventListener('click', () => {
      taskTitleInput.focus();
      taskTitleInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  // Ripple effect bindings for any clicked element with ripple class
  document.body.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const rippleElement = target.closest('.ripple') as HTMLElement;
    if (rippleElement) {
      createRipple(e, rippleElement);
    }
  });
}

function setActiveFilter(btn: HTMLButtonElement, filterName: 'all' | 'active' | 'completed'): void {
  [filterAllBtn, filterActiveBtn, filterCompletedBtn].forEach(b => {
    b.classList.remove('active');
  });
  btn.classList.add('active');
  currentFilter = filterName;
  render();
}

// Ripple animation creator
function createRipple(event: MouseEvent, element: HTMLElement): void {
  const circle = document.createElement('span');
  const diameter = Math.max(element.clientWidth, element.clientHeight);
  const radius = diameter / 2;

  const rect = element.getBoundingClientRect();
  
  circle.style.width = circle.style.height = `${diameter}px`;
  circle.style.left = `${event.clientX - rect.left - radius}px`;
  circle.style.top = `${event.clientY - rect.top - radius}px`;
  circle.className = 'ripple-circle';

  // Remove existing ripples to save memory
  const previousRipple = element.querySelector('.ripple-circle');
  if (previousRipple) {
    previousRipple.remove();
  }

  element.appendChild(circle);
}
