// APFS clones share data blocks. Fail on unsupported volumes instead of
// silently copying more than 20 GB of camera data.
import Darwin

let destination = CommandLine.arguments[1]
let repetitions = Int(CommandLine.arguments[2])!
let files = Array(CommandLine.arguments.dropFirst(3))
for i in 0..<(files.count * repetitions) {
    if clonefile(files[i % files.count], "\(destination)/shot-\(i).CR3", 0) != 0 {
        perror("clonefile")
        exit(1)
    }
}
