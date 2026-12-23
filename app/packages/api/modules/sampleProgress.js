export function createSampleProgressApi(request) {
  return {
    listSampleProgress(query) {
      return request({ url: '/tk_custom/sample_progress/list', method: 'get', params: query })
    },
    getSampleProgressOptions(params) {
      return request({ url: '/tk_custom/sample_progress/options', method: 'get', params })
    },
    getSampleProgressMyScope() {
      return request({ url: '/tk_custom/sample_progress/my-scope', method: 'get' })
    },
    getSampleProgress(id) {
      return request({ url: `/tk_custom/sample_progress/${id}`, method: 'get' })
    },
    addSampleProgress(data) {
      return request({ url: '/tk_custom/sample_progress', method: 'post', data })
    },
    batchAddSampleProgress(data) {
      return request({ url: '/tk_custom/sample_progress/batch', method: 'post', data })
    },
    updateSampleProgress(data) {
      return request({ url: '/tk_custom/sample_progress', method: 'put', data })
    },
    deleteSampleProgress(ids) {
      return request({ url: `/tk_custom/sample_progress/${Array.isArray(ids) ? ids.join(',') : ids}`, method: 'delete' })
    },
    importSampleProgress(file) {
      const formData = new FormData()
      formData.append('file', file)
      return request({ url: '/tk_custom/sample_progress/import', method: 'post', body: formData })
    },
    uploadSampleProgressFile(file, kind, config = {}) {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('kind', kind)
      if (typeof request.upload === 'function') {
        return request.upload('/tk_custom/sample_progress/upload', formData, config)
      }
      return request({ url: '/tk_custom/sample_progress/upload', method: 'post', body: formData })
    },
    downloadSampleProgressFile(id, kind) {
      return request({
        url: `/tk_custom/sample_progress/${id}/file`,
        method: 'get',
        params: { kind },
        responseType: 'blob',
      })
    },
    transitionSampleProgress(id, data) {
      return request({
        url: `/tk_custom/sample_progress/${id}/transition`,
        method: 'post',
        data,
      })
    },
    getSampleProgressRounds(id) {
      return request({ url: `/tk_custom/sample_progress/${id}/rounds`, method: 'get' })
    },
    getSampleProgressSummary(query) {
      return request({ url: '/tk_custom/sample_progress/summary', method: 'get', params: query })
    },
  }
}
