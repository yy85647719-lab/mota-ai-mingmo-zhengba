import path from 'node:path'
import type { App } from 'electron'
import { WorkspaceService } from '../src/main/workspace'

const projectParent = path.dirname(process.cwd())
const fakeApp = {
  getPath(name: string) {
    if (name === 'documents') return projectParent
    return projectParent
  },
  getAppPath() {
    return process.cwd()
  }
} as Pick<App, 'getPath' | 'getAppPath'> as App

const workspace = new WorkspaceService(fakeApp)
await workspace.ensure()
const sourceFiles = process.argv.slice(2).map((item) => path.resolve(item))
const result = await workspace.importManuscript(sourceFiles.length > 0 ? sourceFiles : undefined)
const status = await workspace.getDossierStatus()

console.log(`Imported ${result.chapterCount} chapter sections.`)
console.log(`Sources: ${result.sourceFiles.join(', ')}`)
console.log(`Index: ${result.indexPath}`)
console.log(`Workspace: ${workspace.projectRoot}`)
console.log(
  `Dossier: ${status.approvedChapterCount} approved, ${status.evidenceChapterCount} evidence, ${status.indexedChapterCount} indexed.`
)
