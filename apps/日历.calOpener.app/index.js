import lunisolar from '/npm/lunisolar@2.5.2/+esm'

const i18n = {
  zh: {
    appName: '中国农历日历',
    prev: '上一页',
    next: '下一页',
    month: '月视图',
    week: '周视图',
    day: '日视图',
    year: '年视图',
    addEvent: '添加事件',
    eventTitle: '事件标题',
    eventDate: '日期',
    eventTime: '时间',
    eventDescription: '事件描述',
    saveEvent: '保存事件',
    close: '关闭',
    noEvents: '无事件',
    save: '保存',
    eventSaved: '事件已保存！',
    fileLoaded: '事件已从文件加载！',
    loadFailed: '加载文件失败：',
    saveFailed: '保存文件失败：',
    confirmDeleteEvent: '确定删除此事件吗？',
    sunday: '日',
    monday: '一',
    tuesday: '二',
    wednesday: '三',
    thursday: '四',
    friday: '五',
    saturday: '六',
    jan: '一月',
    feb: '二月',
    mar: '三月',
    apr: '四月',
    may: '五月',
    jun: '六月',
    jul: '七月',
    aug: '八月',
    sep: '九月',
    oct: '十月',
    nov: '十一月',
    dec: '十二月',
  },
}
const lang = 'zh'
const _ = (key) => i18n[lang][key] || key

function isSameDay(d1, d2) {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  )
}

class CalendarData {
  constructor() {
    this.currentDate = new Date()
    this.selectedDate = new Date()
    this.viewMode = 'month'
    this.observers = []
  }

  addObserver(observer) {
    this.observers.push(observer)
  }

  notifyObservers() {
    this.observers.forEach((obs) => obs.update())
  }

  setViewMode(mode) {
    if (this.viewMode !== mode) {
      this.viewMode = mode
      this.notifyObservers()
    }
  }

  setCurrentDate(date) {
    const normalizedDate = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
    )
    if (!isSameDay(this.currentDate, normalizedDate)) {
      this.currentDate = normalizedDate
      this.notifyObservers()
    }
  }

  setSelectedDate(date) {
    const normalizedDate = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
    )
    if (!isSameDay(this.selectedDate, normalizedDate)) {
      this.selectedDate = normalizedDate
      this.notifyObservers()
    }
  }
}

class EventModel {
  constructor() {
    this.events = []
    this.observers = []
    this.filePath = null
  }

  addObserver(observer) {
    this.observers.push(observer)
  }

  notifyObservers() {
    this.observers.forEach((obs) => obs.update())
  }

  addEvent(event) {
    this.events.push(event)
    this.notifyObservers()
  }

  updateEvent(id, updatedEventData) {
    const index = this.events.findIndex((e) => e.id === id)
    if (index > -1) {
      this.events[index] = {
        ...this.events[index],
        ...updatedEventData,
        id: id,
      }
      this.notifyObservers()
    }
  }

  deleteEvent(id) {
    this.events = this.events.filter((e) => e.id !== id)
    this.notifyObservers()
  }

  getEventsForDate(date) {
    const dateString = date.toISOString().split('T')[0]
    return this.events
      .filter((event) => event.date === dateString)
      .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
  }

  getAllEvents() {
    return [...this.events]
  }

  async loadEventsFromFile() {
    if (typeof $file !== 'undefined' && typeof $file.read === 'function') {
      try {
        if (!this.filePath) {
          this.filePath = await $file.path()
        }
        const buffer = await $file.read()
        const decoder = new TextDecoder('utf-8')
        const jsonString = decoder.decode(buffer).trim()
        this.events = jsonString ? JSON.parse(jsonString) : []
        this.notifyObservers()
      } catch (e) {
        console.error('Error loading events:', e)
        alert(_('loadFailed') + e.message)
        this.events = []
      }
    }
  }

  async saveEventsToFile() {
    if (typeof $file !== 'undefined' && typeof $file.write === 'function') {
      try {
        if (!this.filePath) {
          this.filePath = await $file.path()
        }
        const jsonString = JSON.stringify(this.events, null, 2)
        const encoder = new TextEncoder()
        const buffer = encoder.encode(jsonString)
        await $file.write(buffer.buffer)
      } catch (e) {
        console.error('Error saving events:', e)
        alert(_('saveFailed') + e.message)
      }
    }
  }
}

class CalendarView {
  constructor(containerId, calendarData, eventModel) {
    this.container = document.getElementById(containerId)
    this.calendarData = calendarData
    this.eventModel = eventModel
    this.calendarData.addObserver(this)
    this.eventModel.addObserver(this)
  }
  update() {
    this.render()
  }
  render() {}

  getLunarDate(date) {
    const ls = lunisolar(date)
    return {
      lunarDay: ls.lunar.getDayName(),
      lunarMonth: ls.lunar.getMonthName(),
      ganzhiYear: ls.char8.year.name,
      ganzhiMonth: ls.char8.month.name,
      ganzhiDay: ls.char8.day.name,
      animal: ls.format('cZ'),
      solarTerm: ls.solarTerm ?? '',
      fullLunarString: ls.lunar.toString(),
      fullGregorianString: date.toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'long',
      }),
    }
  }

  isSameDay(d1, d2) {
    return isSameDay(d1, d2)
  }
}

class MonthView extends CalendarView {
  render() {
    const currentDate = this.calendarData.currentDate
    const selectedDate = this.calendarData.selectedDate
    const year = currentDate.getFullYear()
    const month = currentDate.getMonth() // 0-indexed month of the current view

    let html = '<div class="calendar-grid">'
    const dayNames = [
      _('sunday'),
      _('monday'),
      _('tuesday'),
      _('wednesday'),
      _('thursday'),
      _('friday'),
      _('saturday'),
    ]
    dayNames.forEach((day) => {
      html += `<div class="calendar-day-name">${day}</div>`
    })

    // Calculate the first day to display in the 6-week grid
    const firstDayOfMonth = new Date(year, month, 1)
    const startDayOfWeek = firstDayOfMonth.getDay() // 0 for Sunday, 6 for Saturday

    // Start date for the calendar grid (could be previous month)
    const startDate = new Date(year, month, 1)
    startDate.setDate(startDate.getDate() - startDayOfWeek) // Move to the Sunday of the first week

    // Total days to display for 6 weeks (7 days * 6 weeks = 42 days)
    const totalDaysToDisplay = 42

    for (let i = 0; i < totalDaysToDisplay; i++) {
      const fullDate = new Date(
        startDate.getFullYear(),
        startDate.getMonth(),
        startDate.getDate() + i,
      )
      const isToday = this.isSameDay(fullDate, new Date())
      const isSelected = this.isSameDay(fullDate, selectedDate)
      // Check if the current day being rendered belongs to the actual month being viewed
      const isCurrentMonth =
        fullDate.getMonth() === month && fullDate.getFullYear() === year

      const events = this.eventModel.getEventsForDate(fullDate)
      const lunarInfo = this.getLunarDate(fullDate)

      let displayLunar = lunarInfo.lunarDay
      if (lunarInfo.lunarDay === '初一') {
        displayLunar = lunarInfo.lunarMonth
      }

      // Add 'out-of-month' class if the day is not in the current month view
      let dayClass = ''
      if (!isCurrentMonth) {
        dayClass = 'out-of-month'
      } else {
        // This could be 'in-month' but not strictly necessary for current styling
      }
      if (isToday) dayClass += ' today'
      if (isSelected) dayClass += ' selected'

      html += `<div class="calendar-day ${dayClass.trim()}" data-year="${fullDate.getFullYear()}" data-month="${fullDate.getMonth()}" data-day="${fullDate.getDate()}">`
      html += `<div class="gregorian-date">${fullDate.getDate()}</div>`
      html += `<div class="lunar-date">${displayLunar}</div>`
      if (events.length > 0) {
        html += `<div class="event-indicator"></div>`
      }
      html += `</div>`
    }
    html += '</div>'
    this.container.innerHTML = html

    this.container.querySelectorAll('.calendar-day').forEach((dayElement) => {
      dayElement.addEventListener('click', (e) => {
        const year = parseInt(e.currentTarget.dataset.year)
        const month = parseInt(e.currentTarget.dataset.month)
        const day = parseInt(e.currentTarget.dataset.day)
        const clickedDate = new Date(year, month, day)

        // When any day is clicked, navigate to its month and select it
        this.calendarData.setCurrentDate(clickedDate)
        this.calendarData.setSelectedDate(clickedDate)
      })
    })
  }
}

class WeekView extends CalendarView {
  render() {
    const selectedDate = this.calendarData.selectedDate
    const lunarInfo = this.getLunarDate(selectedDate)
    this.container.innerHTML = `<div class="view-placeholder">${_('week')} ${lunarInfo.fullGregorianString} (农历${lunarInfo.fullLunarString})</div>`
  }
}
class DayView extends CalendarView {
  render() {
    const selectedDate = this.calendarData.selectedDate
    const lunarInfo = this.getLunarDate(selectedDate)
    this.container.innerHTML = `<div class="view-placeholder">${_('day')} ${lunarInfo.fullGregorianString} (农历${lunarInfo.fullLunarString} ${lunarInfo.ganzhiDay}日 ${lunarInfo.solarTerm})</div>`
  }
}
class YearView extends CalendarView {
  render() {
    const selectedDate = this.calendarData.selectedDate
    const lunarInfo = this.getLunarDate(selectedDate)
    this.container.innerHTML = `<div class="view-placeholder">${_('year')} ${selectedDate.getFullYear()}年 (${lunarInfo.ganzhiYear}年 【${lunarInfo.animal}】)</div>`
  }
}

class EventListView {
  constructor(containerId, calendarData, eventModel, appController) {
    this.container = document.getElementById(containerId)
    this.calendarData = calendarData
    this.eventModel = eventModel
    this.appController = appController
    this.calendarData.addObserver(this)
    this.eventModel.addObserver(this)
  }

  update() {
    this.render()
  }

  render() {
    const selectedDate = this.calendarData.selectedDate
    const events = this.eventModel.getEventsForDate(selectedDate)
    let html = `<h2>${selectedDate.toLocaleDateString('zh-CN')} - 事件</h2>`
    if (events.length === 0) {
      html += `<p>${_('noEvents')}</p>`
    } else {
      html += `<ul class="event-list">`
      events.forEach((event) => {
        html += `
                            <li data-id="${event.id}">
                                <h3>${event.title}</h3>
                                <p>${event.date} ${event.time ? ' ' + event.time : ''}</p>
                                <p>${event.description}</p>
                                <button class="edit-event-btn" data-id="${event.id}">编辑</button>
                                <button class="delete-event-btn" data-id="${event.id}">删除</button>
                            </li>
                        `
      })
      html += `</ul>`
    }
    this.container.innerHTML = html
    this.addEventListeners()
  }

  addEventListeners() {
    this.container.querySelectorAll('.edit-event-btn').forEach((btn) => {
      btn.onclick = (e) => {
        const eventId = parseInt(e.target.dataset.id)
        const event = this.eventModel
          .getAllEvents()
          .find((e) => e.id === eventId)
        if (event) {
          this.appController.openEventForm(event)
        }
      }
    })
    this.container.querySelectorAll('.delete-event-btn').forEach((btn) => {
      btn.onclick = (e) => {
        const eventId = parseInt(e.target.dataset.id)
        if (confirm(_('confirmDeleteEvent'))) {
          this.eventModel.deleteEvent(eventId)
        }
      }
    })
  }
}

class EventForm {
  constructor(modalId, formId, calendarData, eventModel) {
    this.modal = document.getElementById(modalId)
    this.form = document.getElementById(formId)
    this.closeBtn = this.modal.querySelector('.close-button')
    this.titleInput = this.form.querySelector('#eventTitle')
    this.dateInput = this.form.querySelector('#eventDate')
    this.timeInput = this.form.querySelector('#eventTime')
    this.descriptionInput = this.form.querySelector('#eventDescription')
    this.calendarData = calendarData
    this.eventModel = eventModel
    this.currentEventId = null

    this.closeBtn.onclick = () => this.hide()
    window.onclick = (event) => {
      if (event.target === this.modal) {
        this.hide()
      }
    }
    this.form.onsubmit = (e) => {
      e.preventDefault()
      this.saveEvent()
    }
  }

  show(event = null) {
    if (event) {
      this.currentEventId = event.id
      this.titleInput.value = event.title
      this.dateInput.value = event.date
      this.timeInput.value = event.time || ''
      this.descriptionInput.value = event.description || ''
    } else {
      this.currentEventId = null
      this.form.reset()
      this.dateInput.value = this.calendarData.selectedDate
        .toISOString()
        .split('T')[0]
      this.timeInput.value = ''
      this.descriptionInput.value = ''
    }
    this.modal.style.display = 'flex'
  }

  hide() {
    this.modal.style.display = 'none'
    this.form.reset()
    this.currentEventId = null
  }

  saveEvent() {
    const newEvent = {
      title: this.titleInput.value,
      date: this.dateInput.value,
      time: this.timeInput.value,
      description: this.descriptionInput.value,
    }

    if (this.currentEventId) {
      this.eventModel.updateEvent(this.currentEventId, newEvent)
    } else {
      newEvent.id = Date.now()
      this.eventModel.addEvent(newEvent)
    }
    this.hide()
  }
}

class AppController {
  constructor() {
    this.calendarData = new CalendarData()
    this.eventModel = new EventModel()

    this.monthView = new MonthView(
      'calendarContainer',
      this.calendarData,
      this.eventModel,
    )
    this.weekView = new WeekView(
      'calendarContainer',
      this.calendarData,
      this.eventModel,
    )
    this.dayView = new DayView(
      'calendarContainer',
      this.calendarData,
      this.eventModel,
    )
    this.yearView = new YearView(
      'calendarContainer',
      this.calendarData,
      this.eventModel,
    )
    this.eventListView = new EventListView(
      'eventListContainer',
      this.calendarData,
      this.eventModel,
      this,
    )
    this.eventForm = new EventForm(
      'eventFormModal',
      'eventForm',
      this.calendarData,
      this.eventModel,
    )

    this.views = {
      month: this.monthView,
      week: this.weekView,
      day: this.dayView,
      year: this.yearView,
    }

    this.initUIElements()
    this.calendarData.addObserver(this)
    this.eventModel.addObserver(this)
  }

  initUIElements() {
    document.getElementById('prevBtn').onclick = () => this.navigateDate(-1)
    document.getElementById('nextBtn').onclick = () => this.navigateDate(1)
    document.getElementById('viewModeSelect').onchange = (e) =>
      this.changeViewMode(e.target.value)

    // Remove datePicker logic
    // document.getElementById('datePicker').onchange = (e) => {
    //   const dateStr = e.target.value
    //   if (dateStr) {
    //     const parts = dateStr.split('-').map(Number)
    //     const selectedPickerDate = new Date(parts[0], parts[1] - 1, parts[2])
    //     this.jumpToDate(selectedPickerDate)
    //   }
    // }

    this.yearSelect = document.getElementById('yearSelect')
    this.monthSelect = document.getElementById('monthSelect')

    this.populateYearMonthSelects()

    this.yearSelect.onchange = () => this.jumpToSelectedYearMonth()
    this.monthSelect.onchange = () => this.jumpToSelectedYearMonth()

    document.getElementById('addEventBtn').onclick = () => this.openEventForm()

    this.updateHeaderDisplay()
  }

  populateYearMonthSelects() {
    const currentYear = new Date().getFullYear()
    const startYear = currentYear - 50
    const endYear = currentYear + 50

    // Populate year select
    this.yearSelect.innerHTML = ''
    for (let i = startYear; i <= endYear; i++) {
      const option = document.createElement('option')
      option.value = i
      option.textContent = i + '年'
      this.yearSelect.appendChild(option)
    }

    // Populate month select
    const monthNames = [
      _('jan'),
      _('feb'),
      _('mar'),
      _('apr'),
      _('may'),
      _('jun'),
      _('jul'),
      _('aug'),
      _('sep'),
      _('oct'),
      _('nov'),
      _('dec'),
    ]
    this.monthSelect.innerHTML = ''
    monthNames.forEach((name, index) => {
      const option = document.createElement('option')
      option.value = index // Month is 0-indexed
      option.textContent = name
      this.monthSelect.appendChild(option)
    })
  }

  jumpToSelectedYearMonth() {
    const selectedYear = parseInt(this.yearSelect.value)
    const selectedMonth = parseInt(this.monthSelect.value)
    // Use day 1 to avoid issues with months having fewer days
    const newDate = new Date(selectedYear, selectedMonth, 1)
    this.calendarData.setCurrentDate(newDate)
    this.calendarData.setSelectedDate(newDate)
  }

  update() {
    this.updateHeaderDisplay()
    this.renderCurrentView()
    this.registerMenuActions()
  }

  updateHeaderDisplay() {
    const currentDate = this.calendarData.currentDate
    const year = currentDate.getFullYear()
    const month = currentDate.getMonth()

    // Set year and month select values
    this.yearSelect.value = year
    this.monthSelect.value = month

    const monthNames = [
      _('jan'),
      _('feb'),
      _('mar'),
      _('apr'),
      _('may'),
      _('jun'),
      _('jul'),
      _('aug'),
      _('sep'),
      _('oct'),
      _('nov'),
      _('十二月'),
    ]

    const selectedDate = this.calendarData.selectedDate
    const lunarInfo = this.monthView.getLunarDate(selectedDate)

    let displayString = ''
    switch (this.calendarData.viewMode) {
      case 'month':
        displayString = `(农历 ${lunarInfo.ganzhiYear}年 【${lunarInfo.animal}】)`
        break
      case 'week':
        displayString = `${selectedDate.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })} (农历${lunarInfo.fullLunarString})`
        break
      case 'day':
        displayString = `${selectedDate.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })} (农历${lunarInfo.fullLunarString} ${lunarInfo.ganzhiDay}日 ${lunarInfo.solarTerm})`
        break
      case 'year':
        displayString = `(农历 ${lunarInfo.ganzhiYear}年 【${lunarInfo.animal}】)`
        break
    }

    document.getElementById('currentDateDisplay').textContent = displayString
    document.getElementById('addEventBtn').textContent = _('addEvent')
    document.getElementById('prevBtn').textContent = _('prev')
    document.getElementById('nextBtn').textContent = _('next')
    document.getElementById('saveEventBtn').textContent = _('saveEvent')
    document.getElementById('eventTitleLabel').textContent = _('eventTitle')
    document.getElementById('eventDateLabel').textContent = _('eventDate')
    document.getElementById('eventTimeLabel').textContent = _('eventTime')
    document.getElementById('eventDescriptionLabel').textContent =
      _('eventDescription')

    const viewModeSelect = document.getElementById('viewModeSelect')
    viewModeSelect.innerHTML = `
                    <option value="month">${_('month')}</option>
                    <option value="week">${_('week')}</option>
                    <option value="day">${_('day')}</option>
                    <option value="year">${_('year')}</option>
                `
    viewModeSelect.value = this.calendarData.viewMode
  }

  renderCurrentView() {
    const currentView = this.views[this.calendarData.viewMode]
    if (currentView) {
      currentView.render()
    }
  }

  navigateDate(direction) {
    const current = this.calendarData.currentDate
    let newDate
    switch (this.calendarData.viewMode) {
      case 'month':
        newDate = new Date(
          current.getFullYear(),
          current.getMonth() + direction,
          current.getDate(), // Keep current day if possible
        )
        break
      case 'week':
        newDate = new Date(
          current.getFullYear(),
          current.getMonth(),
          current.getDate() + direction * 7,
        )
        break
      case 'day':
        newDate = new Date(
          current.getFullYear(),
          current.getMonth(),
          current.getDate() + direction,
        )
        break
      case 'year':
        newDate = new Date(current.getFullYear() + direction, 0, 1)
        break
      default:
        newDate = current
    }
    this.calendarData.setCurrentDate(newDate)
    this.calendarData.setSelectedDate(newDate)
  }

  changeViewMode(mode) {
    this.calendarData.setViewMode(mode)
  }

  jumpToDate(date) {
    this.calendarData.setCurrentDate(date)
    this.calendarData.setSelectedDate(date)
  }

  openEventForm(event = null) {
    this.eventForm.show(event)
  }

  registerMenuActions() {
    if (
      typeof $window !== 'undefined' &&
      typeof $window.registerMenus === 'function'
    ) {
      const menus = []
      if (typeof $file !== 'undefined' && typeof $file.write === 'function') {
        menus.push({
          id: 'saveEvents',
          name: _('save'),
          execute: () => this.eventModel.saveEventsToFile(),
        })
      }
      $window.registerMenus(...menus)
    }
  }

  async initialize() {
    if (typeof $file !== 'undefined' && typeof $file.read === 'function') {
      await this.eventModel.loadEventsFromFile()
    } else {
      document.body.classList.add('readonly')
    }
    this.update()
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const app = new AppController()
  app.initialize()
})
